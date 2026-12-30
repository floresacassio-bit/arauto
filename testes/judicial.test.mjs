import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { trataInteracao } from '../src/interacoes.js';
import { COMANDOS } from '../src/comandos.js';
import { mensagemJud, artigosJud, fundamentoJud, assinanteJud, considerandosDe, numerosJud, tituloJud, arquivoJud } from '../src/judicial/modelo.js';
import { geraPdfJud } from '../src/judicial/pdf.js';
import { limpaCacheEmojis } from '../src/judicial/fluxo.js';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const D = { dia: 24, mes: 9, ano: 2006 };
const MODELO = `<:Brasao_brasil:1542621330816635042> **| REPÚBLICA FEDERAL DO BRASIL**
<:stf:999> **| SUPREMO TRIBUNAL FEDERAL**

\`\`\`Diário da Justiça Eletrônico\`\`\`


**PORTARIA N° 03, DE 24 DE SETEMBRO DE 2006.**

*Dispõe sobre a nomeação de Ministro.*

**O PRESIDENTE DO SUPREMO TRIBUNAL FEDERAL**, no uso das atribuições que lhe são conferidas pelo Regimento Interno da Corte;

CONSIDERANDO a necessidade de garantir a regularidade dos atos;

**RESOLVE:**

**Art. 1º** Fica nomeada a Ministra **SABRINA ODEBRECHT**.

**Art. 2º** Compete ao Tabelião Extraordinário:
I. acompanhar os procedimentos;
II. examinar os documentos.

**Art. 3º** Este Ato entra em vigor na data de sua publicação.

**Publique-se. Registre-se. Cumpra-se.**

Brasília, 24 de setembro de 2006.

**Ministro HUMBERTO MARTINS**
Presidente do Supremo Tribunal Federal

*(Assinado e datado eletronicamente)*`;

test('mensagem igual ao modelo da Portaria nº 03/2006 (cabeçalho com RFB e STF, DJe, considerandos, RESOLVE, incisos, fecho)', () => {
  const { artigos, acrescentou } = artigosJud('Art. 1º Fica nomeada a Ministra **SABRINA ODEBRECHT**.\nArt. 2º Compete ao Tabelião Extraordinário:\nI. acompanhar os procedimentos;\nII. examinar os documentos.');
  assert.equal(acrescentou, true);
  const t = mensagemJud({ tipo: 'portaria', numero: 3, data: D, ementa: 'Dispõe sobre a nomeação de Ministro', fundamento: fundamentoJud(''), considerandos: considerandosDe('CONSIDERANDO a necessidade de garantir a regularidade dos atos;'), artigos, assinante: assinanteJud({}) }, { stf: '<:stf:999>' });
  assert.equal(t, MODELO);
  // sem considerandos o preâmbulo termina em vírgula; sem o emoji :stf: no servidor, sai ⚖️
  const s = mensagemJud({ tipo: 'resolucao', numero: 12, data: D, ementa: 'E.', fundamento: fundamentoJud('O PRESIDENTE DO SUPREMO TRIBUNAL FEDERAL, no uso da competência do art. 13 do RISTF.'), considerandos: [], artigos: artigosJud('Texto solto.').artigos, assinante: assinanteJud({ STF_PRESIDENTE_NOME: 'Fulano de Tal' }) });
  assert.match(s, /^<:Brasao_brasil:\d+> .*\n⚖️ \*\*\| SUPREMO TRIBUNAL FEDERAL\*\*/); assert.match(s, /\*\*O PRESIDENTE DO SUPREMO TRIBUNAL FEDERAL\*\*, no uso da competência do art\. 13 do RISTF,\n\n\*\*RESOLVE:\*\*/);
  assert.match(s, /\*\*RESOLUÇÃO N° 12, DE 24 DE SETEMBRO DE 2006\.\*\*/); assert.match(s, /\*\*Art\. 1º\*\* Texto solto\.\n\n\*\*Art\. 2º\*\* Este Ato/); assert.match(s, /\*\*Ministro FULANO DE TAL\*\*/);
});

test('numeração por tipo (títulos e arquivos do canal), título e arquivo', () => {
  const msgs = [{ content: '**PORTARIA N° 03, DE 24 DE SETEMBRO DE 2006.**' }, { content: '**INSTRUÇÃO NORMATIVA N° 02, DE 20 DE SETEMBRO DE 2006.**' }, { content: '**ATO N° 5, DE 1 DE MAIO DE 2006.** CONTRATO N° 9' }, { attachments: [{ filename: 'portaria_stf_n0701102006.pdf' }] }];
  assert.deepEqual([...numerosJud(msgs, 'portaria')].sort((a, b) => a - b), [3, 7]); assert.deepEqual([...numerosJud(msgs, 'instrucao')], [2]); assert.deepEqual([...numerosJud(msgs, 'ato')], [5]);
  assert.equal(tituloJud('instrucao', 2, D), 'INSTRUÇÃO NORMATIVA N° 02, DE 24 DE SETEMBRO DE 2006'); assert.equal(arquivoJud('portaria', 3, D), 'portaria_stf_n0324092006.pdf');
});

test('PDF do ato judicial: A4, título no metadado, negrito do Discord vira negrito', async () => {
  const bytes = await geraPdfJud({ tipo: 'portaria', numero: 3, data: D, ementa: 'Dispõe sobre X.', fundamento: fundamentoJud(''), considerandos: ['a necessidade'], artigos: artigosJud('Art. 1º Fica nomeada a Ministra **SABRINA ODEBRECHT**.\nI. inciso;').artigos, assinante: assinanteJud({}) });
  const doc = await PDFDocument.load(bytes); assert.equal(doc.getPageCount() >= 1, true); assert.match(doc.getTitle(), /PORTARIA N° 03/);
  let texto = null; try { const dir = mkdtempSync(join(tmpdir(), 'jud-')), arq = join(dir, 'a.pdf'); writeFileSync(arq, bytes); texto = execFileSync('pdftotext', [arq, '-']).toString(); } catch { /* sem pdftotext: pula a conferência do texto */ }
  if (texto !== null) { assert.match(texto, /SABRINA ODEBRECHT/); assert.ok(!texto.includes('**')); assert.match(texto, /Publique-se\. Registre-se\. Cumpra-se\./); }
});

// ---- Fluxo ----
const ENC = new TextEncoder(), hex = u => Buffer.from(u).toString('hex');
const par = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const env = { DISCORD_BOT_TOKEN: 'x', DISCORD_PUBLIC_KEY: hex(new Uint8Array(await webcrypto.subtle.exportKey('raw', par.publicKey))), DISCORD_APP_ID: 'BOT', STF_ATOS_CANAL_ID: 'CSTF', CARGOS_PRESIDENTE_STF_IDS: 'PSTF', PAUSED: 'true', FROZEN_AT: '2026-12-09T21:00:00-03:00' };
function discord(canalMsgs = []) {
  const st = { editado: null, postados: [], seguintes: [], arquivos: {}, enviados: [] };
  const f = async (url, op = {}) => {
    const u = new URL(url), p = u.pathname.replace('/api/v10', ''), m = op.method || 'GET';
    if (op.body instanceof FormData) { const pj = JSON.parse(op.body.get('payload_json')), arq = {}; for (const [k, v] of op.body.entries()) if (k.startsWith('files[')) arq[v.name] = Buffer.from(await v.arrayBuffer()); if (m === 'PATCH') st.editado = { ...pj, arq }; else if (/\/webhooks\/BOT\/T$/.test(p)) st.reabrir = { ...pj, arq }; else st.enviados.push({ ...pj, arq, p }); return new Response('{}'); }
    if (m === 'PATCH') { st.editado = JSON.parse(op.body); return new Response('{}'); }
    if (m === 'POST' && /\/webhooks\/BOT\/T$/.test(p)) { st.seguintes.push(JSON.parse(op.body)); return new Response('{}'); }
    if (m === 'POST' && /\/channels\/CSTF\/messages$/.test(p)) { st.postados.push(JSON.parse(op.body)); return new Response('{}'); }
    if (m === 'GET' && /\/channels\/CSTF\/messages$/.test(p)) return new Response(JSON.stringify(canalMsgs));
    if (m === 'GET' && /\/guilds\/G\/emojis$/.test(p)) return new Response(JSON.stringify([{ name: 'stf', id: '777' }, { name: 'Brasao_brasil', id: '1542621330816635042' }]));
    if (u.host === 'cdn.test') return new Response(st.arquivos[u.pathname.slice(1)] || '', { status: st.arquivos[u.pathname.slice(1)] ? 200 : 404 });
    return new Response('{}', { status: 404 });
  };
  return { st, f };
}
const assinado = async obj => { const corpo = JSON.stringify(obj), c = '1', sig = new Uint8Array(await webcrypto.subtle.sign({ name: 'Ed25519' }, par.privateKey, ENC.encode(c + corpo))); return new Request('https://x/interacoes', { method: 'POST', body: corpo, headers: { 'x-signature-ed25519': hex(sig), 'x-signature-timestamp': c } }); };
const roda = async (obj, d) => { const pend = []; const r = await trataInteracao(await assinado(obj), env, { waitUntil: p => pend.push(p) }, d.f); const j = await r.json(); await Promise.all(pend); return j; };
const PRES = { roles: ['PSTF'], nick: 'Min. Humberto Martins', user: { id: 'U9', username: 'h' } };
const base = { application_id: 'BOT', token: 'T', guild_id: 'G', channel_id: 'C1', member: PRES };
const comp = o => Object.entries(o).map(([k, v]) => ({ type: 1, components: [{ type: 4, custom_id: k, value: v }] }));
const CAMPOS = { ementa: 'Dispõe sobre a nomeação de Ministro', fundamento: '', considerandos: 'a necessidade de garantir a regularidade dos atos', corpo: 'Art. 1º Fica nomeada a Ministra **SABRINA ODEBRECHT**.', numdata: '' };
const form = (ops, campos = CAMPOS, tipo = 'portaria') => ({ ...base, type: 5, data: { custom_id: `jud:form:${tipo}:${ops}`, components: comp(campos) } });
const msgDe = d => { d.st.arquivos['rascunho.json'] = d.st.editado.arq['rascunho.json']; return { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }] }; };

test('/atojudicial registrado: tipos, formato (mensagem padrão), nitro, publico', () => {
  const c = COMANDOS.find(x => x.name === 'atojudicial');
  assert.deepEqual(c.options.map(o => o.name), ['tipo', 'formato', 'nitro', 'publico']); assert.deepEqual(c.options[0].choices.map(x => x.value), ['portaria', 'resolucao', 'instrucao', 'ato']);
  assert.equal(c.options[1].choices[0].value, 'm'); assert.ok(c.description.length <= 100);
});

test('só o Presidente do STF (ou a administração) usa; outro membro recebe aviso', async () => {
  const d = discord();
  const r = await roda({ ...base, member: { roles: ['OUTRO'], user: { id: 'X' } }, type: 2, data: { type: 1, name: 'atojudicial', options: [{ name: 'tipo', value: 'portaria' }] } }, d);
  assert.equal(r.type, 4); assert.match(r.data.content, /Presidente do Supremo Tribunal Federal/);
  const ok = await roda({ ...base, type: 2, data: { type: 1, name: 'atojudicial', options: [{ name: 'tipo', value: 'portaria' }] } }, d);
  assert.equal(ok.type, 9); assert.equal(ok.data.custom_id, 'jud:form:portaria:0:m:0'); assert.equal(ok.data.components.length, 5);
});

test('prévia no modelo (com o emoji :stf: do servidor), número seguinte do canal; Finalizar entrega as partes; Reabrir volta', async () => {
  limpaCacheEmojis();
  const d = discord([{ content: '**PORTARIA N° 02, DE 1 DE SETEMBRO DE 2006.**' }]);
  await roda(form('0:m:0'), d);
  const e = d.st.editado; assert.match(e.content, /^<:Brasao_brasil:\d+> \*\*\| REPÚBLICA FEDERAL DO BRASIL\*\*\n<:stf:777> \*\*\| SUPREMO TRIBUNAL FEDERAL\*\*/);
  assert.match(e.content, /\*\*PORTARIA N° 03, DE 20 DE DEZEMBRO DE 2006\.\*\*/); assert.match(e.content, /prévia \(só você vê\)/); assert.deepEqual(Object.keys(e.arq), ['rascunho.json']);
  assert.deepEqual(e.components[0].components.map(c => c.custom_id), ['jud:pub', 'jud:edit', 'jud:mais', 'jud:nd', 'jud:can']);
  const msg = msgDe(d);
  await roda({ ...base, type: 3, data: { custom_id: 'jud:pub' }, message: msg }, d);
  assert.match(d.st.editado.content, /pronto\(a\) \(só você vê\)/); assert.equal(d.st.postados.length, 0);
  const tudo = d.st.seguintes.map(s => s.embeds[0].description).join('\n'); assert.match(tudo, /\*\*Ministro HUMBERTO MARTINS\*\*\nPresidente do Supremo Tribunal Federal/); assert.match(tudo, /Este Ato entra em vigor/);
  assert.equal(d.st.reabrir.components[0].components[0].custom_id, 'jud:reabre');
  const r = await roda({ ...base, type: 3, data: { custom_id: 'jud:reabre' }, message: msg }, d); assert.equal(r.type, 6); assert.match(d.st.editado.content, /prévia \(só você vê\)/);
});

test('público: posta no canal em mensagens de até 2.000; PDF opcional vai junto; Mais texto acrescenta artigos', async () => {
  limpaCacheEmojis();
  const d = discord(); await roda(form('1:a:0'), d);
  assert.ok(Object.keys(d.st.editado.arq).some(n => /^previa_portaria_stf_n01/.test(n)));
  let msg = msgDe(d);
  await roda({ ...base, type: 5, data: { custom_id: 'jud:maisform', components: comp({ novo: 'Art. 2º ' + 'x'.repeat(2500) + '\nArt. 3º Terceiro.' }) }, message: msg }, d);
  const r = JSON.parse(d.st.editado.arq['rascunho.json']); assert.equal(r.artigos.length, 4);
  msg = msgDe(d);
  await roda({ ...base, type: 3, data: { custom_id: 'jud:pub' }, message: msg }, d);
  const partes = [...d.st.postados.map(p => p.content), ...d.st.enviados.filter(x => /CSTF/.test(x.p)).map(x => x.content)];
  assert.ok(partes.length >= 2); for (const p of partes) assert.ok(p.length <= 2000);
  assert.ok(d.st.enviados.some(x => Object.keys(x.arq).includes('portaria_stf_n0120122006.pdf'))); assert.match(d.st.editado.content, /publicado\(a\) em <#CSTF>/);
});
