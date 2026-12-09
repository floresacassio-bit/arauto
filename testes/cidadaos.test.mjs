import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { trataInteracao } from '../src/interacoes.js';
import { CARGOS } from '../src/config.js';
import { montaPagina, paginas, listaCidadaos } from '../src/cidadania.js';
import { COMANDOS } from '../src/comandos.js';

const ENC = new TextEncoder(), hex = u => Buffer.from(u).toString('hex');
const par = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const env = { DISCORD_BOT_TOKEN: 'x', DISCORD_PUBLIC_KEY: hex(new Uint8Array(await webcrypto.subtle.exportKey('raw', par.publicKey))), DISCORD_APP_ID: 'BOT' };
const MOD = '1357867220675334227';
const membro = (i, nome, extra = {}) => ({ user: { id: String(100000000000000000n + BigInt(i)), username: 'u' + i, global_name: nome, bot: false }, nick: null, roles: [CARGOS.CIDADANIA], ...extra });

// Discord de mentira: devolve os membros em páginas de 1000 e registra o que foi pedido
function discord(membros, { status = 200 } = {}) {
  const st = { chamadas: [], editado: null };
  const f = async (url, op = {}) => {
    const u = new URL(url), p = u.pathname.replace('/api/v10', ''); st.chamadas.push([op.method || 'GET', p + u.search]);
    if (/\/guilds\/G\/members$/.test(p)) {
      if (status !== 200) return new Response(JSON.stringify({ message: 'Missing Access', code: 50001 }), { status });
      const depois = BigInt(u.searchParams.get('after') || '0'), lim = +u.searchParams.get('limit');
      return new Response(JSON.stringify(membros.filter(m => BigInt(m.user.id) > depois).sort((a, b) => (BigInt(a.user.id) < BigInt(b.user.id) ? -1 : 1)).slice(0, lim)));
    }
    if (op.method === 'PATCH' && /\/webhooks\//.test(p)) { st.editado = JSON.parse(op.body); return new Response('{}'); }
    return new Response('{}', { status: 404 });
  };
  return { st, f };
}
const assinado = async obj => {
  const corpo = JSON.stringify(obj), carimbo = '1700000000', sig = new Uint8Array(await webcrypto.subtle.sign({ name: 'Ed25519' }, par.privateKey, ENC.encode(carimbo + corpo)));
  return new Request('https://x/interacoes', { method: 'POST', body: corpo, headers: { 'x-signature-ed25519': hex(sig), 'x-signature-timestamp': carimbo } });
};
const roda = async (obj, d) => { const pend = []; const r = await trataInteracao(await assinado(obj), env, { waitUntil: p => pend.push(p) }, d.f); const corpo = await r.json(); await Promise.all(pend); return corpo; };
const base = { application_id: 'BOT', token: 'T', guild_id: 'G', channel_id: 'C1', member: { roles: [MOD], nick: 'Mod', user: { id: 'M1', username: 'mod' } } };
const cmd = (publico) => ({ ...base, type: 2, data: { type: 1, name: 'cidadaos', options: publico === undefined ? [] : [{ name: 'publico', type: 5, value: publico }] } });
const botao = id => ({ ...base, type: 3, data: { custom_id: id, component_type: 2 } });

test('o comando /cidadaos está registrado, com a opção "publico"', () => {
  const c = COMANDOS.find(x => x.name === 'cidadaos'); assert.equal(c.type, 1); assert.equal(c.options[0].name, 'publico'); assert.equal(c.options[0].type, 5);
});
test('lista só quem tem o cargo, sem bots, em ordem alfabética (ignora acento e caixa) e usa o apelido do servidor', async () => {
  const ms = [membro(1, 'zeca'), membro(2, 'Álvaro'), membro(3, 'Bia', { nick: 'Ana Souza' }), membro(4, 'sem cargo', { roles: ['outro'] }), membro(5, 'robô', { user: { id: '100000000000000005', username: 'r', bot: true } }), membro(6, 'Carla')];
  const d = discord(ms), r = await listaCidadaos(d.f ? (m, p) => fetchApi(d, m, p) : null, 'G');
  async function fetchApi(dd, m, p) { const x = await dd.f('https://discord.com/api/v10' + p, { method: m }); const t = await x.text(); return { ok: x.ok, status: x.status, json: t ? JSON.parse(t) : null }; }
  assert.deepEqual(r.lista.map(p => p.nome), ['Álvaro', 'Ana Souza', 'Carla', 'zeca']);
});
test('/cidadaos responde só para quem usou e depois edita a mensagem com título, total, nome e menção', async () => {
  const d = discord([membro(1, 'Fulano de Tal'), membro(2, 'Beltrana')]), r = await roda(cmd(), d);
  assert.deepEqual(r, { type: 5, data: { flags: 64 } });
  const c = d.st.editado.content; assert.match(c, /^🪪 \| CIDADÃOS BRASILEIROS\n-# Cargo Cidadania Brasileira ・ 2 pessoas/);
  assert.match(c, /\*\*Beltrana\*\* ・ <@100000000000000002>\n\*\*Fulano de Tal\*\* ・ <@100000000000000001>/);
  assert.deepEqual(d.st.editado.allowed_mentions, { parse: [] }); assert.deepEqual(d.st.editado.components, []);   // uma página: sem botões
});
test('publico:true responde para todos no canal', async () => { assert.deepEqual(await roda(cmd(true), discord([membro(1, 'A')])), { type: 5, data: { flags: 0 } }); });
test('muitos membros: páginas cabem em 2000 caracteres, nenhum se perde e os botões navegam', async () => {
  const ms = Array.from({ length: 1200 }, (_, i) => membro(i + 1, 'Nome Comprido Numero ' + String(i).padStart(4, '0') + ' x'.repeat(2)));   // > 1000: exige duas leituras
  const d = discord(ms), r = await roda(cmd(), d);
  const lista = (await listaCidadaos(async (m, p) => { const x = await d.f('https://discord.com/api/v10' + p, { method: m }); return { ok: x.ok, status: x.status, json: await x.json() }; }, 'G')).lista;
  assert.equal(lista.length, 1200); assert.ok(d.st.chamadas.filter(([m, p]) => /members\?/.test(p)).length >= 2, 'leu em mais de uma página de 1000');
  const pgs = paginas(lista); assert.ok(pgs.length > 5); assert.equal(pgs.flat().length, 1200);
  for (let n = 0; n < pgs.length; n++) assert.ok(montaPagina(lista, n).content.length <= 2000, 'página ' + n);
  const p0 = montaPagina(lista, 0), pu = montaPagina(lista, pgs.length - 1);
  assert.equal(p0.components[0].components[0].disabled, true); assert.equal(p0.components[0].components[2].disabled, false);
  assert.equal(pu.components[0].components[2].disabled, true); assert.match(p0.content, new RegExp(`Página 1 de ${pgs.length}`));
  const b = await roda(botao('cid:2'), d); assert.deepEqual(b, { type: 6 }); assert.match(d.st.editado.content, new RegExp(`Página 3 de ${pgs.length}`));
  const fora = await roda(botao('cid:9999'), d); assert.match(d.st.editado.content, new RegExp(`Página ${pgs.length} de ${pgs.length}`));
});
test('ninguém com o cargo', async () => { const d = discord([membro(1, 'A', { roles: [] })]); await roda(cmd(), d); assert.match(d.st.editado.content, /0 pessoas[\s\S]*Ninguém tem o cargo ainda\./); });
test('nome com formatação não quebra a linha', async () => { const d = discord([membro(1, '*Fu_lano*')]); await roda(cmd(), d); assert.match(d.st.editado.content, /\*\*\\\*Fu\\_lano\\\*\*\* ・/); });
test('sem permissão do Discord (intent desligado): explica como ligar', async () => { const d = discord([], { status: 403 }); await roda(cmd(), d); assert.match(d.st.editado.content, /^❌ .*Server Members Intent/); });
test('só a administração usa e os botões também respeitam isso', async () => {
  const d = discord([membro(1, 'A')]), intruso = { ...base.member, roles: ['qualquer'] };
  assert.match((await roda({ ...cmd(), member: intruso }, d)).data.content, /não tem permissão/);
  assert.match((await roda({ ...botao('cid:1'), member: intruso }, d)).data.content, /não tem permissão/); assert.equal(d.st.chamadas.length, 0);
});
