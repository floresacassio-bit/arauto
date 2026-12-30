import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { trataInteracao } from '../src/interacoes.js';
import { COMANDOS } from '../src/comandos.js';
import { divulgacaoProjeto, autoresDe, mensagemProjeto, numerosProjeto, artigosProjeto, tituloProjeto, arquivoProjeto } from '../src/projetos/modelo.js';
import { geraPdfProjeto } from '../src/projetos/pdf.js';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SCRIPT } from '../src/atos/ferramenta.js';

const D = { dia: 20, mes: 12, ano: 2006 };

test('autoria: "Nome - PARTIDO/UF", feminino por "Deputada", vários autores', () => {
  assert.deepEqual(autoresDe('Deputada Maria Souza - pt/rs\nJoão Luís Mélenchon — PDT / RJ'), [{ nome: 'Maria Souza', partido: 'PT', uf: 'RS', fem: true }, { nome: 'João Luís Mélenchon', partido: 'PDT', uf: 'RJ', fem: false }]);
  assert.deepEqual(autoresDe('', 'Fulano'), [{ nome: 'Fulano', partido: '', uf: '', fem: false }]);
});

test('mensagem no modelo da Assembleia, título e arquivo', () => {
  const { artigos, acrescentou } = artigosProjeto('Art. 1º Fica instituído o Cadastro.\nArt. 2º O cadastro conterá X.\n§ 1º A inspeção será anual.', 'pl');
  assert.equal(acrescentou, true); assert.equal(artigos.at(-1).texto, 'Esta lei entra em vigor na data de sua publicação.');
  const t = mensagemProjeto({ tipo: 'pl', numero: 7, data: D, ementa: 'Institui o Cadastro.', autores: autoresDe('Deputada Maria Souza - PT/RS'), artigos, justificativa: ['O problema.', 'A proposta.'] });
  assert.equal(t, [
    '<:assembleia:1553844991690805419> **| ASSEMBLEIA NACIONAL**', '-# Gabinete da Deputada Maria Souza', '',
    '**PROJETO DE LEI N° 007, DE 20 DE DEZEMBRO DE 2006**', '-# Institui o Cadastro.', '',
    '**Autoria:** Deputada Maria Souza — PT / RS', '', 'A ASSEMBLEIA NACIONAL decreta:', '',
    '**Art. 1º** Fica instituído o Cadastro.', '', '**Art. 2º** O cadastro conterá X.', '', '§1º A inspeção será anual.', '', '**Art. 3º** Esta lei entra em vigor na data de sua publicação.', '',
    '---', '', '**JUSTIFICATIVA**', '', 'O problema.', '', 'A proposta.', '',
    'Sala das Sessões, 20 de dezembro de 2006.', '', '🖊️ ***Assinado***', '*MARIA SOUZA*', 'Deputada Federal — RS'].join('\n'));
  assert.equal(tituloProjeto('plp', 2, D), 'PROJETO DE LEI COMPLEMENTAR N° 002, DE 20 DE DEZEMBRO DE 2006');
  assert.equal(arquivoProjeto('pec', 1, D, autoresDe('Osmar José Serraglio - PMDB/PR')), 'pec001_2006_serraglio.pdf');
  // PL e PLP têm séries separadas
  const msgs = [{ content: '**PROJETO DE LEI N° 006, DE 1 DE MAIO DE 2004**' }, { content: '**PROJETO DE LEI COMPLEMENTAR N° 002, DE 1 DE MAIO DE 2004**' }, { attachments: [{ filename: 'pl_n00920122006.pdf' }] }, { attachments: [{ filename: 'pl011_2006_serraglio.pdf' }, { filename: 'plp003_2006_x.pdf' }] }];
  assert.deepEqual([...numerosProjeto(msgs, 'pl')].sort((a, b) => a - b), [6, 9, 11]); assert.deepEqual([...numerosProjeto(msgs, 'plp')].sort(), [2, 3]);
});

test('PDF do projeto: A4, com justificativa e assinatura dos autores', async () => {
  const bytes = await geraPdfProjeto({ tipo: 'pl', numero: 7, data: D, ementa: 'Institui o Cadastro — com “aspas”.', autores: autoresDe('Deputada Maria Souza - PT/RS\nJoão - PDT/RJ'), artigos: artigosProjeto('Fica X.', 'pl').artigos, justificativa: Array.from({ length: 12 }, () => 'Parágrafo longo da justificativa com bastante texto. '.repeat(8)) });
  const doc = await PDFDocument.load(bytes); assert.ok(doc.getPageCount() >= 2); assert.match(doc.getTitle(), /Projeto de Lei nº 007/);
});

// ---- Fluxo ----
const ENC = new TextEncoder(), hex = u => Buffer.from(u).toString('hex');
const par = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const env = { DISCORD_BOT_TOKEN: 'x', DISCORD_PUBLIC_KEY: hex(new Uint8Array(await webcrypto.subtle.exportKey('raw', par.publicKey))), DISCORD_APP_ID: 'BOT', PROJETOS_CANAL_ID: 'CPROJ', PAUSED: 'true', FROZEN_AT: '2026-12-09T21:00:00-03:00' };
function discord(canalMsgs = []) {
  const st = { editado: null, enviado: null, postados: [], seguintes: [], arquivos: {} };
  const f = async (url, op = {}) => {
    const u = new URL(url), p = u.pathname.replace('/api/v10', ''), m = op.method || 'GET';
    if (op.body instanceof FormData) { const pj = JSON.parse(op.body.get('payload_json')), arq = {}; for (const [k, v] of op.body.entries()) if (k.startsWith('files[')) arq[v.name] = Buffer.from(await v.arrayBuffer()); if (m === 'PATCH') st.editado = { ...pj, arq }; else if (/\/webhooks\/BOT\/T$/.test(p)) st.reabrir = { ...pj, arq }; else st.enviado = { ...pj, arq, p }; return new Response('{}'); }
    if (m === 'PATCH') { st.editado = JSON.parse(op.body); return new Response('{}'); }
    if (m === 'POST' && /\/webhooks\/BOT\/T$/.test(p)) { st.seguintes.push(JSON.parse(op.body)); return new Response('{}'); }
    if (m === 'POST' && /\/channels\/CPROJ\/messages$/.test(p)) { st.postados.push(JSON.parse(op.body)); return new Response('{}'); }
    if (m === 'GET' && /\/channels\/CPROJ\/messages$/.test(p)) return new Response(JSON.stringify(canalMsgs));
    if (u.host === 'cdn.test') return new Response(st.arquivos[u.pathname.slice(1)] || '', { status: st.arquivos[u.pathname.slice(1)] ? 200 : 404 });
    return new Response('{}', { status: 404 });
  };
  return { st, f };
}
const assinado = async obj => { const corpo = JSON.stringify(obj), c = '1', sig = new Uint8Array(await webcrypto.subtle.sign({ name: 'Ed25519' }, par.privateKey, ENC.encode(c + corpo))); return new Request('https://x/interacoes', { method: 'POST', body: corpo, headers: { 'x-signature-ed25519': hex(sig), 'x-signature-timestamp': c } }); };
const roda = async (obj, d) => { const pend = []; const r = await trataInteracao(await assinado(obj), env, { waitUntil: p => pend.push(p) }, d.f); const j = await r.json(); await Promise.all(pend); return j; };
const DEP = { roles: ['1357867220394311791'], nick: 'Maria Souza', user: { id: 'U1', username: 'm' } };
const base = { application_id: 'BOT', token: 'T', guild_id: 'G', channel_id: 'C1', member: DEP };
const comp = o => Object.entries(o).map(([k, v]) => ({ type: 1, components: [{ type: 4, custom_id: k, value: v }] }));
const form = (op, campos) => ({ ...base, type: 5, data: { custom_id: 'prj:form:pl:' + op, components: comp(campos) } });
const CAMPOS = { ementa: 'Institui o Cadastro Nacional de Obras de Arte Especiais', autores: 'Deputada Maria Souza - PT/RS', corpo: Array.from({ length: 10 }, (_, k) => `Art. ${k + 1}º ` + 'Disposição com bastante texto para alongar a mensagem e forçar a divisão em partes. '.repeat(5)).join('\n'), justificativa: 'O problema.\nA proposta.\nO custo.', numdata: '' };
const finalizar = async d => { d.st.arquivos['rascunho.json'] = d.st.editado.arq['rascunho.json']; return roda({ ...base, type: 3, data: { custom_id: 'prj:pub' }, message: { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }] } }, d); };

test('/projeto: registrado, só para Deputados e administração, abre o formulário', async () => {
  const c = COMANDOS.find(x => x.name === 'projeto'); assert.deepEqual(c.options.map(o => o.name), ['tipo', 'formato', 'nitro', 'publico', 'urgencia', 'assinatura']);
  const d = discord();
  const neg = await roda({ ...base, member: { roles: ['X'], user: { id: 'Z' } }, type: 2, data: { type: 1, name: 'projeto', options: [{ name: 'tipo', value: 'pl' }] } }, d);
  assert.match(neg.data.content, /Deputados/);
  const r = await roda({ ...base, type: 2, data: { type: 1, name: 'projeto', options: [{ name: 'tipo', value: 'plp' }, { name: 'formato', value: 'm' }] } }, d);
  assert.equal(r.type, 9); assert.equal(r.data.custom_id, 'prj:form:plp:0:m:0:0'); assert.equal(r.data.components.length, 5);
});

test('/projeto PDF privado: prévia com número seguinte do canal; Finalizar entrega PDF e cabeçalho, sem postar', async () => {
  const d = discord([{ content: '**PROJETO DE LEI N° 006, DE 1 DE MAIO DE 2004**' }]);
  await roda(form('0:p:0', { ...CAMPOS, corpo: 'Art. 1º Fica X.' }), d);
  assert.match(d.st.editado.content, /^<:Braso_Armas_Brasil:\d+> \*\*\| REPÚBLICA FEDERAL DO BRASIL\*\*\n/); assert.match(d.st.editado.content, /# ``PROJETO DE LEI Nº 007\/2006``/); assert.match(d.st.editado.content, /🔴 \(X\) Não/); assert.match(d.st.editado.content, /prévia \(só você vê\)/); assert.equal(d.st.editado.components[0].components[0].label, 'Finalizar');
  assert.deepEqual(Object.keys(d.st.editado.arq), ['previa_pl007_2006_souza.pdf', 'rascunho.json']);
  await finalizar(d);
  assert.ok(!d.st.enviado && !d.st.postados.length);
  assert.match(d.st.editado.content, /pronto \(só você vê\)\. Texto para copiar:\n```\n<:Braso_Armas_Brasil:\d+> \*\*\| REPÚBLICA FEDERAL DO BRASIL\*\*\n<:assembleia:\d+> \*\*\| ASSEMBLEIA NACIONAL\*\*\n-# Gabinete da Deputada Maria Souza — RS\/PT/); assert.deepEqual(Object.keys(d.st.editado.arq), ['pl007_2006_souza.pdf']);
});

test('/projeto mensagem: privado em partes para copiar (sem e com Nitro); público posta em mensagens de até 2.000', async () => {
  let d = discord(); await roda(form('0:m:0', CAMPOS), d); await finalizar(d);
  const n = d.st.seguintes.length; assert.ok(n >= 2); assert.ok(d.st.seguintes.every(s => s.flags === 64 && s.embeds[0].description.length - 8 <= 2000));
  assert.match(d.st.seguintes[0].embeds[0].description, /^```\n<:assembleia:\d+> \*\*\| ASSEMBLEIA NACIONAL\*\*\n-# Gabinete da Deputada Maria Souza/);
  assert.match(d.st.seguintes.at(-1).embeds[0].description, /\*MARIA SOUZA\*\nDeputada Federal — RS\n```$/);
  let d2 = discord(); await roda(form('0:m:1', CAMPOS), d2); await finalizar(d2); assert.ok(d2.st.seguintes.length < n);
  let d3 = discord(); await roda(form('1:a:1', CAMPOS), d3); await finalizar(d3);
  assert.deepEqual(Object.keys(d3.st.enviado.arq), ['pl001_2006_souza.pdf']); assert.ok([d3.st.enviado, ...d3.st.postados].every(x => x.content.length <= 2000));
  assert.match(d3.st.editado.content, /publicado em <#CPROJ> em \d+ mensagem\(ns\), com o PDF/);
});

// ---- Layout igual ao modelo da Assembleia (pl007_2006_serraglio.pdf) ----
const { tiraFundo, pngCinza } = new Function(SCRIPT + '; return { tiraFundo, pngCinza };')();
const ASS = await (async () => { const w = 400, h = 150, d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = (y * w + x) * 4, tr = Math.abs(y - (60 + 30 * Math.sin(x / 25))) < 2.5 && x > 40 && x < 360, c = tr ? [20, 30, 110] : [240, 240, 240]; d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255; } const r = tiraFundo(d, w, h); return pngCinza(r.alfa, r.w, r.h, r.tinta); })();
const linhasPdf = (bytes, pag) => { const dir = mkdtempSync(join(tmpdir(), 'prj-')), arq = join(dir, 'p.pdf'); writeFileSync(arq, bytes); const h = execFileSync('pdftotext', ['-bbox', '-f', String(pag), '-l', String(pag), arq, '-']).toString(); const out = []; let ult = null; for (const m of h.matchAll(/xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>([^<]*)</g)) { const y = Math.round(+m[2]); if (y !== ult) { out.push([Math.round(+m[1] * 10) / 10, +m[2], m[3]]); ult = y; } } return out; };
let temPoppler = true; try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); } catch { temPoppler = false; }
test('PDF no layout do modelo: título e autor centrados, ementa à direita, CAPÍTULO, alíneas, assinatura após os artigos e após a justificação', { skip: !temPoppler && 'sem pdftotext' }, async () => {
  const { artigos } = artigosProjeto('CAPÍTULO I — DISPOSIÇÕES GERAIS\nArt. 1º Esta Lei disciplina X.\nArt. 2º Configura conflito:\nI — no período de seis meses:\na) prestar serviço a quem tenha relacionamento relevante em razão do exercício do cargo, direta ou indiretamente;\nCapítulo II — Disposições finais\nArt. 3º Esta Lei entra em vigor noventa dias após a data de sua publicação.', 'pl');
  assert.deepEqual(artigos.filter(a => a.divisao).map(a => a.divisao), ['CAPÍTULO I — DISPOSIÇÕES GERAIS', 'CAPÍTULO II — DISPOSIÇÕES FINAIS']);
  assert.match(mensagemProjeto({ tipo: 'pl', numero: 7, data: D, ementa: 'E.', autores: autoresDe('Osmar José Serraglio - PMDB/PR'), artigos, justificativa: [] }), /\*\*CAPÍTULO I — DISPOSIÇÕES GERAIS\*\*\n\n\*\*Art\. 1º\*\* Esta Lei/);
  const bytes = await geraPdfProjeto({ tipo: 'pl', numero: 7, data: { dia: 28, mes: 6, ano: 2006 }, ementa: 'Dispõe sobre o conflito de interesses no exercício de cargo do Governo Federal.', autores: autoresDe('Osmar José Serraglio - PMDB/PR'), artigos, justificativa: ['Primeiro parágrafo.', 'Segundo parágrafo.'], assinatura: { alfaPng: ASS, tinta: [20, 30, 110] } });
  const p1 = linhasPdf(bytes, 1), acha = t => p1.find(l => l[2] === t);
  const perto = (v, alvo) => assert.ok(Math.abs(v - alvo) < 0.8, `${v} ≠ ${alvo}`);
  perto(acha('PROJETO')[0], 216.2); perto(acha('PROJETO')[1], 79.1);
  assert.ok(Math.abs(acha('(Do')[0] - 214.0) < 0.6); assert.equal(acha('Dispõe')[0], 312.4); assert.ok(Math.abs(acha('Dispõe')[1] - 144.4) < 0.8);
  assert.equal(acha('A')[0], 162.4); assert.equal(p1.find(l => l[2] === 'a)')[0], 179.4); assert.equal(acha('Deputado')[0] > 150, true);
  const p2 = linhasPdf(bytes, 2); assert.equal(p2[0][2], 'JUSTIFICAÇÃO'); assert.equal(p2[0][0], 268); assert.ok(p2.some(l => l[2] === 'Sala'));
  const fim = p2.filter(l => l[2] === 'Deputado').at(-1); assert.ok(Math.abs(fim[0] - 241.1) < 0.6);   // bloco final deslocado como no modelo
  assert.match(execFileSync('pdfimages', ['-list', '-'], { input: Buffer.from(bytes) }).toString(), /image|smask/);
});

test('/projeto com assinatura anexada: confere, mostra "Continuar" com a imagem e a leva até o PDF final', async () => {
  const d = discord(); d.st.arquivos['ass.png'] = ASS;
  const r = await roda({ ...base, type: 2, data: { type: 1, name: 'projeto', options: [{ name: 'tipo', value: 'pl' }, { name: 'assinatura', value: 'A1' }], resolved: { attachments: { A1: { url: 'https://cdn.test/ass.png', size: ASS.length, filename: 'ass.png' } } } } }, d);
  assert.equal(r.type, 5); assert.match(d.st.editado.content, /Assinatura recebida/); assert.deepEqual(Object.keys(d.st.editado.arq), ['assinatura.png']);
  assert.equal(d.st.editado.components[0].components[0].custom_id, 'prj:cont:pl:0:p:0:0');
  const f2 = await roda({ ...base, type: 3, data: { custom_id: 'prj:cont:pl:0:p:0:0' } }, d); assert.equal(f2.type, 9);
  d.st.arquivos['assinatura.png'] = ASS;
  await roda({ ...form('0:p:0', { ...CAMPOS, corpo: 'Art. 1º Fica X.' }), message: { attachments: [{ filename: 'assinatura.png', url: 'https://cdn.test/assinatura.png' }] } }, d);
  assert.deepEqual(Object.keys(d.st.editado.arq), ['previa_pl001_2006_souza.pdf', 'rascunho.json', 'assinatura.png']); assert.match(d.st.editado.content, /a que você anexou/);
  d.st.arquivos['rascunho.json'] = d.st.editado.arq['rascunho.json'];
  await roda({ ...base, type: 3, data: { custom_id: 'prj:pub' }, message: { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }, { filename: 'assinatura.png', url: 'https://cdn.test/assinatura.png' }] } }, d);
  assert.deepEqual(Object.keys(d.st.editado.arq), ['pl001_2006_souza.pdf']);
});

test('divulgação no Discord: idêntica ao modelo da Assembleia (Serraglio), com coautores, PLP em "Outro" e urgência', () => {
  const D6 = { dia: 28, mes: 6, ano: 2006 }, em = 'Dispõe sobre o conflito de interesses.';
  assert.equal(divulgacaoProjeto({ tipo: 'pl', numero: 7, data: D6, ementa: em, autores: autoresDe('Osmar Serraglio - PMDB/PR') }), [
    '<:Braso_Armas_Brasil:1542620191136026634> **| REPÚBLICA FEDERAL DO BRASIL**', '<:assembleia:1553844991690805419> **| ASSEMBLEIA NACIONAL**', '-# Gabinete do Deputado Osmar Serraglio — PR/PMDB', '',
    '# ``PROJETO DE LEI Nº 007/2006``', '', '**Autor(a):** Dep. Osmar Serraglio (PMDB/PR)', '**Coautor(es):** N/A', '**Ementa:** ' + em, '',
    '**Tipo de matéria:**', '📗  (X) Projeto de Lei Ordinária (PL)', '🔖  (  ) Projeto de Emenda à Constituição (PEC)', '📕  (  ) Projeto de Lei Estadual (PLE)', '📒  (  ) Medida Provisória (MP)', '💰  (  ) Plano Plurianual (PPA)', '📓  (  ) Outro: (Especificar)', '',
    '**Regime de Urgência:**', '🟢 (  ) Sim', '🔴 (X) Não', '', '**ASSINATURA**', 'Osmar Serraglio', '-# <:assembleia:1553844991690805419> Deputado Federal pelo Paraná'].join('\n'));
  const t = divulgacaoProjeto({ tipo: 'plp', numero: 2, data: D6, ementa: em, autores: autoresDe('Deputada Maria do Rosário - PT/RS\nPaulo Silva - PDT/SP') }, { urgente: true });
  assert.match(t, /\*\*Coautor\(es\):\*\* Dep\. Paulo Silva \(PDT\/SP\)/); assert.match(t, /📓  \(X\) Outro: Projeto de Lei Complementar \(PLP\)/); assert.match(t, /🟢 \(X\) Sim\n🔴 \(  \) Não/);
  assert.match(t, /Maria do Rosário\n-# <:assembleia:\d+> Deputada Federal pelo Rio Grande do Sul\nPaulo Silva\n-# <:assembleia:\d+> Deputado Federal por São Paulo$/);
  assert.match(divulgacaoProjeto({ tipo: 'pec', numero: 1, data: D6, ementa: em, autores: autoresDe('X - PT/SP') }), /# ``PROPOSTA DE EMENDA À CONSTITUIÇÃO Nº 001\/2006``[\s\S]*🔖  \(X\)/);
});

test('texto sem "Art.": cada linha vira um artigo, com incisos, parágrafos e alíneas no artigo de cima', () => {
  const { artigos } = artigosProjeto('Fica proibido o uso de X:\nI - em escolas;\nII - em hospitais, observado o seguinte:\na) nos horários de visita;\nA multa será de cem reais.\nParágrafo único. Dobra na reincidência.', 'pl');
  assert.deepEqual(artigos.map(a => [a.texto, a.extras.length]), [['Fica proibido o uso de X:', 3], ['A multa será de cem reais.', 1], ['Esta lei entra em vigor na data de sua publicação.', 0]]);
  const com = artigosProjeto('Art. 1º Fica proibido\no uso de X.', 'pl').artigos; assert.equal(com[0].texto, 'Fica proibido o uso de X.');   // com "Art.", a linha continua o artigo
});

test('/projeto "Mais texto": acrescenta blocos além dos 4.000 caracteres, corrige ou tira o último, e Editar não perde os blocos', async () => {
  const d = discord(); await roda(form('0:p:0:0', { ...CAMPOS, corpo: 'Art. 1º Primeiro.' }), d);
  assert.deepEqual(d.st.editado.components[0].components.map(c => c.custom_id), ['prj:pub', 'prj:edit', 'prj:mais', 'prj:nd', 'prj:can']);
  const msg = () => { d.st.arquivos['rascunho.json'] = d.st.editado.arq['rascunho.json']; return { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }] }; };
  const rasc = () => JSON.parse(d.st.editado.arq['rascunho.json']);
  let m = await roda({ ...base, type: 3, data: { custom_id: 'prj:mais' }, message: msg() }, d); assert.equal(m.data.components.length, 1);
  await roda({ ...base, type: 5, data: { custom_id: 'prj:maisform', components: comp({ novo: 'Art. 2º ' + 'x'.repeat(3900) }) }, message: msg() }, d);
  await roda({ ...base, type: 5, data: { custom_id: 'prj:maisform', components: comp({ novo: 'Art. 3º Terceiro.' }) }, message: msg() }, d);
  assert.equal(rasc().artigos.length, 4); assert.match(d.st.editado.content, /3 blocos/);
  m = await roda({ ...base, type: 3, data: { custom_id: 'prj:mais' }, message: msg() }, d); assert.equal(m.data.components[0].components[0].value, 'Art. 3º Terceiro.');
  await roda({ ...base, type: 5, data: { custom_id: 'prj:maisform', components: comp({ ultimo: '', novo: '' }) }, message: msg() }, d);   // apagou o último
  assert.equal(rasc().artigos.length, 3);
  await roda({ ...form('0:p:0:0', { ...CAMPOS, corpo: 'Art. 1º Primeiro corrigido.' }), message: msg() }, d);
  assert.equal(rasc().artigos[0].texto, 'Primeiro corrigido.'); assert.equal(rasc().artigos.length, 3);
});

test('autoria: "Dep.", "Deputado Federal", "(PARTIDO/UF)" e ";" não saem dobrados nem perdidos', () => {
  const casos = { 'Dep. Renan Calheiros (PMDB/AL)': ['Renan Calheiros', 'PMDB', 'AL', false], 'Dep. Dep. Renan Calheiros (PMDB/AL)': ['Renan Calheiros', 'PMDB', 'AL', false], 'Deputado Federal Osmar Serraglio - PMDB/PR': ['Osmar Serraglio', 'PMDB', 'PR', false], 'Dep.ª Luiza Erundina, PSB-SP': ['Luiza Erundina', 'PSB', 'SP', true], 'Renan Calheiros PMDB/AL': ['Renan Calheiros', 'PMDB', 'AL', false], 'Jandira Feghali (PC do B/RJ)': ['Jandira Feghali', 'PCdoB', 'RJ', false], 'Depieri Souza - PT/SP': ['Depieri Souza', 'PT', 'SP', false] };
  for (const [t, [nome, partido, uf, fem]] of Object.entries(casos)) assert.deepEqual(autoresDe(t)[0], { nome, partido, uf, fem }, t);
  assert.equal(autoresDe('Ana - PT/SP; Dep. Beto (PSDB/MG)').length, 2);
  const t = divulgacaoProjeto({ tipo: 'pl', numero: 1, data: D, ementa: 'E.', autores: autoresDe('Dep. Renan Calheiros (PMDB/AL)') });
  assert.match(t, /\*\*Autor\(a\):\*\* Dep\. Renan Calheiros \(PMDB\/AL\)\n/); assert.match(t, /Deputado Federal por Alagoas/);
});

test('depois de Finalizar: mensagem só para o autor com o rascunho e "Reabrir prévia", que traz a prévia de volta', async () => {
  const d = discord(); await roda(form('0:p:0:0', { ...CAMPOS, corpo: 'Art. 1º Fica X.' }), d);
  d.st.arquivos['rascunho.json'] = d.st.editado.arq['rascunho.json'];
  const msg = { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }] };
  await roda({ ...base, type: 3, data: { custom_id: 'prj:pub' }, message: msg }, d);
  assert.equal(d.st.reabrir.flags, 64); assert.deepEqual(Object.keys(d.st.reabrir.arq), ['rascunho.json']); assert.equal(d.st.reabrir.components[0].components[0].custom_id, 'prj:reabre');
  d.st.editado = null; const r = await roda({ ...base, type: 3, data: { custom_id: 'prj:reabre' }, message: msg }, d);
  assert.equal(r.type, 6); assert.match(d.st.editado.content, /prévia \(só você vê\)/); assert.equal(d.st.editado.components[0].components[0].custom_id, 'prj:pub');
});

test('formulários avisam que o texto continua na prévia, dentro dos limites do Discord (rótulo ≤ 45, dica ≤ 100)', async () => {
  const { formulario } = await import('../src/atos/fluxo.js'), { TIPOS } = await import('../src/atos/modelo.js'), { formularioProjeto } = await import('../src/projetos/fluxo.js');
  const forms = [...['pl', 'plp', 'pec'].map(t => formularioProjeto(t, {})), ...Object.keys(TIPOS).map(t => formulario(t, true))];
  for (const fm of forms) {
    const campos = fm.data.components.map(l => l.components[0]);
    for (const c of campos) { assert.ok(c.label.length <= 45, c.label); assert.ok(!c.placeholder || c.placeholder.length <= 100, c.placeholder); }
    const corpo = campos.find(c => c.custom_id === 'corpo'); assert.match(corpo.label, /o resto vai na prévia/); assert.match(corpo.placeholder, /Mais texto/);
  }
});
