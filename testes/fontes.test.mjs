import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { leLink, extraiFonte, salvaNoGithub } from '../src/fontes.js';
import { criaApi } from '../src/discord.js';
import { trataInteracao } from '../src/interacoes.js';
import { COMANDOS } from '../src/comandos.js';

const msgs = [
  { id: '3', timestamp: '2026-12-20T15:00:00Z', content: 'Segue o relatório.', author: { id: 'U1', username: 'manu', global_name: 'Manuela' }, embeds: [], attachments: [{ id: 'a1', filename: 'relatorio.pdf', content_type: 'application/pdf', size: 1000, url: 'https://cdn.discordapp.com/r.pdf' }, { id: 'a2', filename: 'foto.png', content_type: 'image/png', size: 10, url: 'https://cdn.discordapp.com/f.png' }] },
  { id: '2', timestamp: '2026-12-20T14:00:00Z', content: 'O banco quebrou.', author: { id: 'W', username: 'Marco Maciel', bot: true }, webhook_id: 'WH', embeds: [], attachments: [] },
  { id: '1', timestamp: '2026-12-20T13:00:00Z', content: '', author: { id: 'B', username: 'Arauto', bot: true }, embeds: [{ title: 'DECRETO Nº 30', description: 'Dispõe sobre...' }], attachments: [] },
];
function mundo({ vazio = false, privado = true } = {}) {
  const st = { chamadas: [], github: {}, refs: { main: 'abc' }, editado: null };
  const f = async (url, op = {}) => {
    const u = new URL(url), m = op.method || 'GET'; st.chamadas.push([m, u.host + u.pathname + u.search]);
    if (u.host === 'cdn.discordapp.com') return new Response(new Uint8Array([37, 80, 68, 70]));
    if (u.host === 'api.github.com') {
      const p = u.pathname.replace('/repos/floresacassio-bit/alrp-npcs', ''), corpo = op.body ? JSON.parse(op.body) : null;
      if (p === '') return Response.json({ private: privado });
      if (p.startsWith('/git/ref/heads/')) { const b = p.slice(15); return st.refs[b] ? Response.json({ object: { sha: st.refs[b] } }) : new Response('{}', { status: 404 }); }
      if (m === 'POST' && p === '/git/refs') { st.refs[corpo.ref.slice(11)] = corpo.sha; return new Response('{}', { status: 201 }); }
      if (m === 'PUT') { st.github[p.slice(10)] = Buffer.from(corpo.content, 'base64').toString('utf8'); return new Response('{}', { status: 201 }); }
    }
    const p = u.pathname.replace('/api/v10', '');
    if (p === '/channels/C1') return Response.json({ id: 'C1', name: 'plenário', type: 0, guild_id: 'G' });
    if (p === '/channels/C1/messages') return Response.json(vazio ? msgs.map(x => ({ ...x, content: '', embeds: [], attachments: [] })) : msgs);
    if (p === '/channels/C1/messages/2') return Response.json(msgs[1]);
    if (m === 'PATCH' && /\/webhooks\//.test(p)) { st.editado = op.body; return new Response('{}'); }
    return new Response('{}', { status: 404 });
  };
  return { st, f };
}
const AI = { chamadas: 0, async toMarkdown(x) { this.chamadas++; return [{ name: x.name, format: 'markdown', data: '# relatorio.pdf\n## Metadata\n- PDFFormatVersion=1.4\n- Creator=Writer\n\n## Contents\n### Page 1\nO Hansa tinha garantias.' }]; } };

test('lê o link do canal, do tópico e da mensagem', () => {
  assert.deepEqual(leLink('https://discord.com/channels/123/456'), { servidor: '123', canal: '456', msg: null });
  assert.deepEqual(leLink('<https://ptb.discord.com/channels/123/456/789>'), { servidor: '123', canal: '456', msg: '789' });
  assert.equal(leLink('olá'), null);
});

test('extrai o canal (PDF em texto, embed, nome do NPC) e salva no GitHub privado', async () => {
  const w = mundo();
  // o mundo usa "C1"; troca o leitor de link por um canal numérico mapeado
  const f2 = async (url, op) => w.f(String(url).replace('/channels/111', '/channels/C1'), op);
  const r = await extraiFonte(criaApi({ DISCORD_BOT_TOKEN: 'x' }, f2), { AI }, 'https://discord.com/channels/9/111', { f: f2 });
  assert.equal(r.mensagens, 3); assert.equal(r.pdfs, 1);
  assert.match(r.texto, /## Marco Maciel · 20\/12\/2026 11:00\n\nO banco quebrou\./);
  assert.match(r.texto, /### Anexo: relatorio\.pdf\n\n### Page 1\nO Hansa tinha garantias\./); assert.ok(!r.texto.includes('PDFFormatVersion'));
  assert.match(r.texto, /\(anexo: foto\.png, imagem\)/);
  assert.match(r.texto, /\*\*DECRETO Nº 30\*\*/);
  assert.ok(r.texto.indexOf('DECRETO') < r.texto.indexOf('O banco quebrou'));   // ordem cronológica
  const g = await salvaNoGithub({ GITHUB_TOKEN: 't' }, r, { f: w.f, agora: Date.parse('2026-12-29T23:50:00Z') });
  assert.equal(g.caminho, 'diario/fontes/2026-12-29-2050-plenario.md');
  assert.match(w.st.github[g.caminho], /Anexo: relatorio\.pdf/);
  assert.equal(w.st.refs.diario, 'abc');
  const pub = await salvaNoGithub({ GITHUB_TOKEN: 't' }, r, { f: mundo({ privado: false }).f });
  assert.match(pub.aviso, /não é privado/);
});

test('mensagens vazias: avisa do Message Content Intent', async () => {
  const w = mundo({ vazio: true }), f2 = async (url, op) => w.f(String(url).replace('/channels/111', '/channels/C1'), op);
  const r = await extraiFonte(criaApi({ DISCORD_BOT_TOKEN: 'x' }, f2), { AI }, 'https://discord.com/channels/9/111', { f: f2 });
  assert.ok(r.avisos.some(a => /Message Content Intent/.test(a)));
});

test('/extrair é só da administração e responde com o arquivo', async () => {
  assert.ok(COMANDOS.find(c => c.name === 'extrair'));
  const ENC = new TextEncoder(), hex = u => Buffer.from(u).toString('hex');
  const par = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const env = { DISCORD_BOT_TOKEN: 'x', DISCORD_PUBLIC_KEY: hex(new Uint8Array(await webcrypto.subtle.exportKey('raw', par.publicKey))), AI, GITHUB_TOKEN: 't' };
  const w = mundo(), f2 = async (url, op) => w.f(String(url).replace('/channels/111', '/channels/C1'), op);
  const manda = async (member) => {
    const obj = { application_id: 'BOT', token: 'T', guild_id: '9', channel_id: 'X', type: 2, member, data: { type: 1, name: 'extrair', options: [{ name: 'link', value: 'https://discord.com/channels/9/111' }] } };
    const corpo = JSON.stringify(obj), sig = new Uint8Array(await webcrypto.subtle.sign({ name: 'Ed25519' }, par.privateKey, ENC.encode('1' + corpo)));
    const pend = []; const r = await trataInteracao(new Request('https://x/interacoes', { method: 'POST', body: corpo, headers: { 'x-signature-ed25519': hex(sig), 'x-signature-timestamp': '1' } }), env, { waitUntil: p => pend.push(p) }, f2);
    const j = await r.json(); await Promise.all(pend); return j;
  };
  const neg = await manda({ roles: [], user: { id: 'U9' } });
  assert.match(neg.data.content, /administração/);
  const j = await manda({ roles: ['1357867220675334227'], user: { id: 'M1' } });
  assert.equal(j.type, 5);
  assert.ok(w.st.editado instanceof FormData);
  const payload = JSON.parse(w.st.editado.get('payload_json'));
  assert.match(payload.content, /Salvo para o Claude em `diario\/fontes\/.*-plenario\.md`/);
  assert.ok(w.st.editado.get('files[0]'));
});
