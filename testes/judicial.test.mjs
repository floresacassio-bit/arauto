import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { trataInteracao } from '../src/interacoes.js';
import { COMANDOS } from '../src/comandos.js';
import { mensagemJud, divulgacaoJud, corpoJud, fundamentoJud, assinanteJud, considerandosDe, numerosJud, tituloJud, arquivoJud } from '../src/judicial/modelo.js';
import { geraPdfJud } from '../src/judicial/pdf.js';
import { limpaCacheEmojis } from '../src/judicial/fluxo.js';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const D = { dia: 24, mes: 9, ano: 2006 };
// Portaria GP nº 69/2019 (o modelo real), com a ementa que o servidor acrescenta
const MODELO = `<:Brasao_brasil:1542621330816635042> **| SUPREMO TRIBUNAL FEDERAL**
-# Gabinete da Presidência

**PORTARIA GP Nº 69, DE 24 DE SETEMBRO DE 2006.**

*Instaura inquérito e designa Ministro para a sua condução.*

**O PRESIDENTE DO SUPREMO TRIBUNAL FEDERAL**, no uso de suas atribuições que lhe confere o Regimento Interno,

**CONSIDERANDO** que velar pela intangibilidade das prerrogativas do Supremo Tribunal Federal é atribuição regimental do Presidente da Corte (RISTF, art. 13, I);

**CONSIDERANDO** a existência de notícias fraudulentas,

**RESOLVE**, nos termos do art. 43 e seguintes do Regimento Interno, instaurar inquérito para apuração dos fatos.

Designo para a condução do feito a eminente Ministra **Sabrina Odebrecht**.

Ministro **HUMBERTO MARTINS**
Presidente`;

test('mensagem igual à Portaria GP nº 69/2019 (timbre, CONSIDERANDO com ";" e "," no último, RESOLVE, texto livre), com ementa', () => {
  const corpo = corpoJud('RESOLVE, nos termos do art. 43 e seguintes do Regimento Interno, instaurar inquérito para apuração dos fatos.\nDesigno para a condução do feito a eminente Ministra **Sabrina Odebrecht**.');
  assert.equal(corpo.modo, 'livre'); assert.equal(corpo.acrescentou, false);
  const t = mensagemJud({ tipo: 'portaria', numero: 69, data: D, ementa: 'Instaura inquérito e designa Ministro para a sua condução', fundamento: fundamentoJud(''), considerandos: considerandosDe('CONSIDERANDO que velar pela intangibilidade das prerrogativas do Supremo Tribunal Federal é atribuição regimental do Presidente da Corte (RISTF, art. 13, I);\na existência de notícias fraudulentas,'), corpo, assinante: assinanteJud({}) });
  assert.equal(t, MODELO);
  // com "Art.": RESOLVE: e artigos (vigência acrescentada); sem considerandos
  const s = mensagemJud({ tipo: 'resolucao', numero: 12, data: D, ementa: 'E.', fundamento: fundamentoJud('O PRESIDENTE DO SUPREMO TRIBUNAL FEDERAL, no uso da competência do art. 13 do RISTF.'), considerandos: [], corpo: corpoJud('Art. 1º Fica X.\nI. inciso;\nII. outro.'), assinante: assinanteJud({ STF_PRESIDENTE_NOME: 'Fulano de Tal' }) });
  assert.ok(s.startsWith('<:Brasao_brasil:1542621330816635042> **| SUPREMO TRIBUNAL FEDERAL**\n-# Gabinete da Presidência\n')); assert.ok(!/REPÚBLICA FEDERAL|:stf:/.test(s)); assert.match(s, /no uso da competência do art\. 13 do RISTF,\n\n\*\*RESOLVE:\*\*\n\n\*\*Art\. 1º\*\* Fica X\.\nI\. inciso;\nII\. outro\.\n\n\*\*Art\. 2º\*\* Este Ato entra em vigor/);
  assert.match(s, /\*\*RESOLUÇÃO Nº 12, DE 24 DE SETEMBRO DE 2006\.\*\*/); assert.match(s, /Ministro \*\*FULANO DE TAL\*\*\nPresidente$/);
});

test('numeração por tipo (títulos e arquivos do canal), título e arquivo', () => {
  const msgs = [{ content: '**PORTARIA GP Nº 3, DE 24 DE SETEMBRO DE 2006.**' }, { content: '**INSTRUÇÃO NORMATIVA N° 02, DE 20 DE SETEMBRO DE 2006.**' }, { content: '**ATO N° 5, DE 1 DE MAIO DE 2006.** CONTRATO N° 9' }, { attachments: [{ filename: 'portaria_gp_n0701102006.pdf' }] }, { content: '**PORTARIA N° 05, DE 1 DE MAIO DE 2006.**' }];
  assert.deepEqual([...numerosJud(msgs, 'portaria')].sort((a, b) => a - b), [3, 5, 7]); assert.deepEqual([...numerosJud(msgs, 'instrucao')], [2]); assert.deepEqual([...numerosJud(msgs, 'ato')], [5]);
  assert.equal(tituloJud('instrucao', 2, D), 'INSTRUÇÃO NORMATIVA Nº 2, DE 24 DE SETEMBRO DE 2006'); assert.equal(arquivoJud('portaria', 3, D), 'portaria_gp_n0324092006.pdf');
});

test('PDF no layout da Portaria GP nº 69/2019: timbre, título, CONSIDERANDO, RESOLVE, assinatura; cabe numa página', async () => {
  const bytes = await geraPdfJud({ tipo: 'portaria', numero: 69, data: D, ementa: 'Instaura inquérito', fundamento: fundamentoJud(''), considerandos: ['a necessidade', 'a urgência'], corpo: corpoJud('nos termos do art. 43, instaurar inquérito.\nDesigno a Ministra **SABRINA ODEBRECHT**.'), assinante: assinanteJud({}) });
  const doc = await PDFDocument.load(bytes); assert.equal(doc.getPageCount(), 1); assert.match(doc.getTitle(), /PORTARIA GP Nº 69/);
  let texto = null; try { const dir = mkdtempSync(join(tmpdir(), 'jud-')), arq = join(dir, 'a.pdf'); writeFileSync(arq, bytes); texto = execFileSync('pdftotext', ['-layout', arq, '-']).toString(); } catch { /* sem pdftotext */ }
  if (texto !== null) {
    for (const t of ['Gabinete da Presidência', 'PORTARIA GP Nº 69, DE 24 DE SETEMBRO DE 2006.', 'CONSIDERANDO a necessidade;', 'CONSIDERANDO a urgência,', 'RESOLVE, nos termos do art. 43', 'SABRINA ODEBRECHT', 'Ministro HUMBERTO MARTINS', 'Presidente']) assert.ok(texto.includes(t), t);
    assert.ok(!texto.includes('**'));
  }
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
  assert.deepEqual(c.options[1].choices.map(x => x.value), ['m', 'p']); assert.ok(c.options[1].description.length <= 100); assert.ok(c.description.length <= 100);
});

test('só o Presidente do STF (ou a administração) usa; outro membro recebe aviso', async () => {
  const d = discord();
  const r = await roda({ ...base, member: { roles: ['OUTRO'], user: { id: 'X' } }, type: 2, data: { type: 1, name: 'atojudicial', options: [{ name: 'tipo', value: 'portaria' }] } }, d);
  assert.equal(r.type, 4); assert.match(r.data.content, /Presidente do Supremo Tribunal Federal/);
  const ok = await roda({ ...base, type: 2, data: { type: 1, name: 'atojudicial', options: [{ name: 'tipo', value: 'portaria' }] } }, d);
  assert.equal(ok.type, 9); assert.equal(ok.data.custom_id, 'jud:form:portaria:0:m:0'); assert.equal(ok.data.components.length, 5);
});

test('prévia no modelo (brasão e SUPREMO TRIBUNAL FEDERAL), número seguinte do canal; Finalizar entrega as partes; Reabrir volta', async () => {
  limpaCacheEmojis();
  const d = discord([{ content: '**PORTARIA GP Nº 2, DE 1 DE SETEMBRO DE 2006.**' }]);
  await roda(form('0:m:0'), d);
  const e = d.st.editado; assert.match(e.content, /^<:Brasao_brasil:\d+> \*\*\| SUPREMO TRIBUNAL FEDERAL\*\*\n-# Gabinete da Presidência\n/);
  assert.match(e.content, /\*\*PORTARIA GP Nº 3, DE 20 DE DEZEMBRO DE 2006\.\*\*/); assert.match(e.content, /-# Gabinete da Presidência/); assert.match(e.content, /prévia \(só você vê\)/); assert.deepEqual(Object.keys(e.arq), ['rascunho.json']);
  assert.deepEqual(e.components[0].components.map(c => c.custom_id), ['jud:pub', 'jud:edit', 'jud:mais', 'jud:nd', 'jud:can']);
  const msg = msgDe(d);
  await roda({ ...base, type: 3, data: { custom_id: 'jud:pub' }, message: msg }, d);
  assert.match(d.st.editado.content, /pronto\(a\) \(só você vê\)/); assert.equal(d.st.postados.length, 0);
  const tudo = d.st.seguintes.map(s => s.embeds[0].description).join('\n'); assert.match(tudo, /Ministro \*\*HUMBERTO MARTINS\*\*\nPresidente/); assert.match(tudo, /Este Ato entra em vigor/);
  assert.equal(d.st.reabrir.components[0].components[0].custom_id, 'jud:reabre');
  const r = await roda({ ...base, type: 3, data: { custom_id: 'jud:reabre' }, message: msg }, d); assert.equal(r.type, 6); assert.match(d.st.editado.content, /prévia \(só você vê\)/);
});

test('público com texto inteiro: posta no canal em mensagens de até 2.000; Mais texto acrescenta artigos', async () => {
  limpaCacheEmojis();
  const d = discord(); await roda(form('1:m:0'), d);
  assert.deepEqual(Object.keys(d.st.editado.arq), ['rascunho.json']);
  let msg = msgDe(d);
  await roda({ ...base, type: 5, data: { custom_id: 'jud:maisform', components: comp({ novo: 'Art. 2º ' + 'x'.repeat(2500) + '\nArt. 3º Terceiro.' }) }, message: msg }, d);
  const r = JSON.parse(d.st.editado.arq['rascunho.json']); assert.equal(r.corpo.artigos.length, 4);
  msg = msgDe(d);
  await roda({ ...base, type: 3, data: { custom_id: 'jud:pub' }, message: msg }, d);
  assert.ok(d.st.postados.length >= 2); for (const p of d.st.postados) assert.ok(p.content.length <= 2000);
  assert.match(d.st.postados.map(p => p.content).join('\n'), /x{100}[\s\S]*Ministro \*\*HUMBERTO MARTINS\*\*/); assert.match(d.st.editado.content, /publicado\(a\) em <#CSTF>/);
});

test('PDF: a mensagem não traz o inteiro teor, só cabeçalho, título, ementa, (EM ANEXO), data e assinatura, como nos decretos', async () => {
  const t = divulgacaoJud({ tipo: 'portaria', numero: 69, data: D, ementa: 'Instaura inquérito', assinante: assinanteJud({}) });
  assert.equal(t, ['<:Brasao_brasil:1542621330816635042> **| SUPREMO TRIBUNAL FEDERAL**', '-# Gabinete da Presidência', '', '**PORTARIA GP Nº 69, DE 24 DE SETEMBRO DE 2006.**', '', '*Instaura inquérito.*', '', '(EM ANEXO)', '', '*Brasília, 24 de setembro de 2006.*', '', '🖊️ *Assinado*', 'Ministro **HUMBERTO MARTINS**', 'Presidente'].join('\n'));
  limpaCacheEmojis();
  // público: uma mensagem com a divulgação e o PDF; o formato antigo "a" vale como PDF
  for (const fmt of ['p', 'a']) {
    const d = discord(); await roda(form(`1:${fmt}:0`), d);
    assert.ok(Object.keys(d.st.editado.arq).some(n => /^previa_portaria_gp_n01/.test(n))); assert.match(d.st.editado.content, /\(EM ANEXO\)/); assert.ok(!/RESOLVE/.test(d.st.editado.content.split('-# ───')[0]));
    await roda({ ...base, type: 3, data: { custom_id: 'jud:pub' }, message: msgDe(d) }, d);
    const env1 = d.st.enviados.filter(x => /CSTF/.test(x.p)); assert.equal(env1.length, 1); assert.equal(d.st.postados.length, 0);
    assert.match(env1[0].content, /\(EM ANEXO\)\n\n\*Brasília, 20 de dezembro de 2006\.\*\n\n🖊️ \*Assinado\*\nMinistro \*\*HUMBERTO MARTINS\*\*\nPresidente$/); assert.deepEqual(Object.keys(env1[0].arq), ['portaria_gp_n0120122006.pdf']);
  }
  // privado: o texto de divulgação para copiar e o PDF
  const d = discord(); await roda(form('0:p:0'), d); await roda({ ...base, type: 3, data: { custom_id: 'jud:pub' }, message: msgDe(d) }, d);
  assert.match(d.st.editado.content, /Poste o texto abaixo junto com o PDF anexado:\n```\n<:Brasao_brasil/); assert.deepEqual(Object.keys(d.st.editado.arq), ['portaria_gp_n0120122006.pdf']);
});
