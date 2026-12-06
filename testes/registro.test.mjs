import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { trataInteracao } from '../src/interacoes.js';
import { CARGOS } from '../src/config.js';

const ENC = new TextEncoder(), hex = u => Buffer.from(u).toString('hex');
const par = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const CHAVE = hex(new Uint8Array(await webcrypto.subtle.exportKey('raw', par.publicKey)));
const env = { DISCORD_BOT_TOKEN: 'x', DISCORD_PUBLIC_KEY: CHAVE, DISCORD_APP_ID: 'BOT' };

const MOD = '1357867220675334227', BOOSTER = 'b00', ACIMA = 'acima', J1 = 'j1', J2 = 'j2';
// Discord de mentira, com cargos, membros e registro de tudo que o bot fez
function discord(opc = {}) {
  const st = { roles: [CARGOS.NOVOS_MEMBROS, J1], nick: 'Antigo', chamadas: [], reacao: null, msg: null, orig: null, ...opc };
  const cargos = [{ id: 'g', name: '@everyone', position: 0 }, { id: CARGOS.NOVOS_MEMBROS, name: 'Novos Membros', position: 1 }, { id: CARGOS.CIDADANIA, name: 'Cidadania Brasileira', position: 2 }, { id: J1, name: 'Presidente', position: 3 }, { id: J2, name: 'Ministro', position: 4 }, { id: MOD, name: 'Moderador', position: 5 }, { id: BOOSTER, name: 'Booster', position: 6, managed: true }, { id: 'botrole', name: 'ALRP Bot', position: 20 }, { id: ACIMA, name: 'Dono do mundo', position: 30 }];
  const f = async (url, op = {}) => {
    const u = new URL(url), m = op.method || 'GET', corpo = op.body ? JSON.parse(op.body) : null; st.chamadas.push([m, u.pathname.replace('/api/v10', ''), corpo]);
    const r = (s, o) => new Response(o === undefined ? null : JSON.stringify(o), { status: s });
    const p = u.pathname.replace('/api/v10', '');
    if (st.falha && st.falha(m, p)) return r(403, { message: 'Missing Permissions', code: 50013 });
    if (m === 'GET' && /\/guilds\/G\/roles$/.test(p)) return r(200, cargos);
    if (m === 'GET' && /\/members\/BOT$/.test(p)) return r(200, { roles: ['botrole'] });
    if (m === 'GET' && /\/members\/U1$/.test(p)) return st.sumiu ? r(404, { message: 'Unknown Member' }) : r(200, { roles: st.roles, nick: st.nick });
    if (m === 'PUT' && /\/members\/U1\/roles\/(.+)$/.test(p)) { st.roles = [...new Set([...st.roles, p.split('/').pop()])]; return r(204); }
    if (m === 'DELETE' && /\/members\/U1\/roles\/(.+)$/.test(p)) { st.roles = st.roles.filter(x => x !== p.split('/').pop()); return r(204); }
    if (m === 'PATCH' && /\/members\/U1$/.test(p)) { if (corpo.roles) st.roles = corpo.roles; if ('nick' in corpo) st.nick = corpo.nick; return r(200, {}); }
    if (m === 'PUT' && /reactions/.test(p)) { st.reacao = decodeURIComponent(p.split('/')[6]); return r(204); }
    if (m === 'POST' && /\/channels\/C1\/messages$/.test(p)) { st.msg = corpo; return r(200, {}); }
    if (m === 'PATCH' && /\/webhooks\//.test(p)) { st.orig = corpo.content; return r(200, {}); }
    return r(404, { message: 'rota inesperada ' + m + ' ' + p });
  };
  return { st, f };
}
const assinado = async (obj, chaveErrada = false) => {
  const corpo = JSON.stringify(obj), carimbo = '1700000000', sig = new Uint8Array(await webcrypto.subtle.sign({ name: 'Ed25519' }, par.privateKey, ENC.encode(carimbo + corpo)));
  return new Request('https://x/interacoes', { method: 'POST', body: corpo, headers: { 'x-signature-ed25519': chaveErrada ? '00'.repeat(64) : hex(sig), 'x-signature-timestamp': carimbo } });
};
const roda = async (obj, d, extra = { AVISO_PUBLICO: 'true' }) => { const pend = []; const r = await trataInteracao(await assinado(obj), { ...env, ...extra }, { waitUntil: p => pend.push(p) }, d.f); const corpo = await r.json(); await Promise.all(pend); return { status: r.status, corpo }; };
const staff = { roles: [MOD], nick: 'Mod', user: { id: 'M1', username: 'mod' } };
const base = { application_id: 'BOT', token: 'T', guild_id: 'G', channel_id: 'C1', member: staff };
const clique = (nome, autor = { id: 'U1', username: 'fulano', global_name: 'Fulano' }) => ({ ...base, type: 2, data: { type: 3, name: nome, target_id: 'M9', resolved: { messages: { M9: { id: 'M9', author: autor } }, members: { U1: { nick: 'Fulaninho' } } } } });
const envio = apelido => ({ ...base, type: 5, data: { custom_id: 'reg:C1:M9:U1', components: [{ type: 1, components: [{ type: 4, custom_id: 'apelido', value: apelido }] }] } });

test('assinatura errada é recusada; ping é respondido', async () => {
  const d = discord(); assert.equal((await trataInteracao(await assinado({ type: 1 }, true), env, { waitUntil() {} }, d.f)).status, 401);
  assert.deepEqual((await roda({ type: 1 }, d)).corpo, { type: 1 });
});
test('quem não é da administração não usa', async () => {
  const d = discord(), r = await roda({ ...clique('Registrar jogador'), member: { roles: ['qualquer'], user: { id: 'X' } } }, d);
  assert.match(r.corpo.data.content, /não tem permissão/); assert.equal(d.st.chamadas.length, 0);
});
test('ficha enviada por bot é recusada', async () => {
  const d = discord(), r = await roda(clique('Trocar personagem', { id: 'B', bot: true }), d); assert.match(r.corpo.data.content, /bot/); assert.equal(d.st.chamadas.length, 0);
});
test('Registrar: abre o modal já com o apelido sugerido', async () => {
  const r = await roda(clique('Registrar jogador'), discord()); assert.equal(r.corpo.type, 9);
  assert.equal(r.corpo.data.custom_id, 'reg:C1:M9:U1'); assert.equal(r.corpo.data.components[0].components[0].value, 'Fulaninho');
});
test('Registrar: cargos, apelido, ✅ e aviso com menção', async () => {
  const d = discord(), r = await roda(envio('  Fulano   de Tal '), d);
  assert.equal(r.corpo.type, 5);
  assert.ok(d.st.roles.includes(CARGOS.CIDADANIA)); assert.ok(!d.st.roles.includes(CARGOS.NOVOS_MEMBROS)); assert.ok(d.st.roles.includes(J1), 'não mexe em outros cargos');
  assert.equal(d.st.nick, 'Fulano de Tal'); assert.equal(d.st.reacao, '✅');
  assert.match(d.st.msg.content, /^✅ \| REGISTRO APROVADO\n<@U1> teve o \*\*registro aprovado\*\*\./); assert.match(d.st.msg.content, /Fulano de Tal/);
  assert.deepEqual(d.st.msg.allowed_mentions, { users: ['U1'] }); assert.equal(d.st.msg.message_reference.message_id, 'M9');
  assert.match(d.st.orig, /^✅ Registro concluído/);
});
test('Registrar: erro de permissão ao dar o cargo não publica aviso', async () => {
  const d = discord({ falha: (m, p) => m === 'PUT' && /roles/.test(p) && !/reactions/.test(p) }), r = await roda(envio('Fulano'), d);
  assert.match(d.st.orig, /^❌ .*Cidadania/); assert.match(d.st.orig, /ACIMA/); assert.equal(d.st.msg, null);
});
test('Registrar: apelido vazio ou grande demais é recusado', async () => {
  assert.match((await roda(envio('   '), discord())).corpo.data.content, /1 a 32/);
  assert.match((await roda(envio('x'.repeat(33)), discord())).corpo.data.content, /1 a 32/);
});
test('Registrar: apelido não quebra a formatação do aviso', async () => {
  const d = discord(); await roda(envio('*Fu_lano*'), d); assert.match(d.st.msg.content, /\\\*Fu\\_lano\\\*/);
});
test('Trocar personagem: tira os cargos, preserva administrativos, de plataforma e acima do bot', async () => {
  const d = discord({ roles: [J1, J2, MOD, BOOSTER, ACIMA] }), r = await roda(clique('Trocar personagem'), d);
  assert.equal(r.corpo.type, 5);
  assert.deepEqual([...d.st.roles].sort(), [ACIMA, BOOSTER, MOD, CARGOS.NOVOS_MEMBROS].sort());
  assert.equal(d.st.nick, null); assert.equal(d.st.reacao, '✅');
  assert.match(d.st.msg.content, /^🔁 \| TROCA DE PERSONAGEM APROVADA\n<@U1> teve a \*\*troca de personagem aprovada\*\*\./);
  assert.match(d.st.orig, /Cargos retirados: Presidente, Ministro/); assert.match(d.st.orig, /Moderador/);
});
test('Trocar personagem: quem já saiu do servidor', async () => {
  const d = discord({ sumiu: true }); await roda(clique('Trocar personagem'), d); assert.match(d.st.orig, /não está mais no servidor/); assert.equal(d.st.msg, null);
});
test('Trocar personagem: se não conseguir zerar o apelido, avisa mas conclui', async () => {
  const d = discord({ roles: [J1], falha: (m, p) => m === 'PATCH' && /members\/U1$/.test(p) && false }); 
  const f0 = d.f; d.f = async (u, o = {}) => (o.body && JSON.parse(o.body).nick === null && o.method === 'PATCH' && !/webhooks/.test(u)) ? new Response(JSON.stringify({ message: 'Missing Permissions' }), { status: 403 }) : f0(u, o);
  await roda(clique('Trocar personagem'), d); assert.match(d.st.orig, /⚠️ .*apelido/); assert.ok(d.st.msg);
});
test('Por padrão não publica aviso no canal, mas reage com ✅ e confirma só para quem usou', async () => {
  const d = discord(); await roda(envio('Fulano'), d, {});
  assert.equal(d.st.msg, null); assert.equal(d.st.reacao, '✅'); assert.match(d.st.orig, /^✅ Registro concluído/);
  const e = discord({ roles: [J1] }); await roda(clique('Trocar personagem'), e, {}); assert.equal(e.st.msg, null); assert.equal(e.st.reacao, '✅');
});

const pessoa = (nome = 'Alterar apelido', nick = 'Antigo') => ({ ...base, type: 2, data: { type: 2, name: nome, target_id: 'U1', resolved: { users: { U1: { id: 'U1', username: 'fulano' } }, members: { U1: { nick } } } } });
const envioApl = apelido => ({ ...base, type: 5, data: { custom_id: 'apl:U1', components: [{ type: 1, components: [{ type: 4, custom_id: 'apelido', value: apelido }] }] } });
test('Alterar apelido: abre o modal com o apelido atual e aceita vazio', async () => {
  const r = await roda(pessoa(), discord()), c = r.corpo.data.components[0].components[0];
  assert.equal(r.corpo.type, 9); assert.equal(r.corpo.data.custom_id, 'apl:U1'); assert.equal(c.value, 'Antigo'); assert.equal(c.required, false); assert.equal(c.min_length, 0);
});
test('Alterar apelido: muda o apelido de qualquer membro e não mexe em cargos nem publica nada', async () => {
  const d = discord({ roles: [J1, J2] }), r = await roda(envioApl('  Novo   Nome '), d);
  assert.equal(r.corpo.type, 5); assert.equal(d.st.nick, 'Novo Nome'); assert.deepEqual(d.st.roles, [J1, J2]);
  assert.equal(d.st.msg, null); assert.equal(d.st.reacao, null); assert.match(d.st.orig, /^✅ Apelido de <@U1> alterado: "Antigo" → "Novo Nome"/);
});
test('Alterar apelido: vazio volta ao nome padrão', async () => {
  const d = discord(); await roda(envioApl('   '), d); assert.equal(d.st.nick, null); assert.match(d.st.orig, /voltou ao nome padrão \(era "Antigo"\)/);
});
test('Alterar apelido: igual ao atual não chama o Discord para mudar', async () => {
  const d = discord(); await roda(envioApl('Antigo'), d); assert.match(d.st.orig, /Nada mudou/); assert.ok(!d.st.chamadas.some(([m, p]) => m === 'PATCH' && /members\/U1$/.test(p)));
});
test('Alterar apelido: apelido grande demais é recusado; quem não é da administração não usa', async () => {
  assert.match((await roda(envioApl('x'.repeat(33)), discord())).corpo.data.content, /32 caracteres/);
  const d = discord(), r = await roda({ ...pessoa(), member: { roles: ['qualquer'], user: { id: 'X' } } }, d); assert.match(r.corpo.data.content, /não tem permissão/);
});
test('Alterar apelido: sem permissão no Discord explica o motivo; membro que saiu é tratado', async () => {
  const d = discord({ falha: (m, p) => m === 'PATCH' && /members\/U1$/.test(p) }); await roda(envioApl('X'), d); assert.match(d.st.orig, /^❌ .*dono do servidor.*Gerenciar apelidos/);
  const e = discord({ sumiu: true }); await roda(envioApl('X'), e); assert.match(e.st.orig, /não está no servidor/);
});
