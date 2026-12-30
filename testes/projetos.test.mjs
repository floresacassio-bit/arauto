import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { trataInteracao } from '../src/interacoes.js';
import { COMANDOS } from '../src/comandos.js';
import { autoresDe, mensagemProjeto, numerosProjeto, artigosProjeto, tituloProjeto, arquivoProjeto } from '../src/projetos/modelo.js';
import { geraPdfProjeto } from '../src/projetos/pdf.js';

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
  assert.equal(arquivoProjeto('pec', 1, D), 'pec_n00120122006.pdf');
  // PL e PLP têm séries separadas
  const msgs = [{ content: '**PROJETO DE LEI N° 006, DE 1 DE MAIO DE 2004**' }, { content: '**PROJETO DE LEI COMPLEMENTAR N° 002, DE 1 DE MAIO DE 2004**' }, { attachments: [{ filename: 'pl_n00920122006.pdf' }] }];
  assert.deepEqual([...numerosProjeto(msgs, 'pl')].sort(), [6, 9]); assert.deepEqual([...numerosProjeto(msgs, 'plp')], [2]);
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
    if (op.body instanceof FormData) { const pj = JSON.parse(op.body.get('payload_json')), arq = {}; for (const [k, v] of op.body.entries()) if (k.startsWith('files[')) arq[v.name] = Buffer.from(await v.arrayBuffer()); if (m === 'PATCH') st.editado = { ...pj, arq }; else st.enviado = { ...pj, arq, p }; return new Response('{}'); }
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
  const c = COMANDOS.find(x => x.name === 'projeto'); assert.deepEqual(c.options.map(o => o.name), ['tipo', 'formato', 'nitro', 'publico']);
  const d = discord();
  const neg = await roda({ ...base, member: { roles: ['X'], user: { id: 'Z' } }, type: 2, data: { type: 1, name: 'projeto', options: [{ name: 'tipo', value: 'pl' }] } }, d);
  assert.match(neg.data.content, /Deputados/);
  const r = await roda({ ...base, type: 2, data: { type: 1, name: 'projeto', options: [{ name: 'tipo', value: 'plp' }, { name: 'formato', value: 'm' }] } }, d);
  assert.equal(r.type, 9); assert.equal(r.data.custom_id, 'prj:form:plp:0:m:0'); assert.equal(r.data.components.length, 5);
});

test('/projeto PDF privado: prévia com número seguinte do canal; Finalizar entrega PDF e cabeçalho, sem postar', async () => {
  const d = discord([{ content: '**PROJETO DE LEI N° 006, DE 1 DE MAIO DE 2004**' }]);
  await roda(form('0:p:0', { ...CAMPOS, corpo: 'Art. 1º Fica X.' }), d);
  assert.match(d.st.editado.content, /PROJETO DE LEI N° 007, DE 20 DE DEZEMBRO DE 2006/); assert.equal(d.st.editado.components[0].components[0].label, 'Finalizar');
  assert.deepEqual(Object.keys(d.st.editado.arq), ['previa_pl_n00720122006.pdf', 'rascunho.json']);
  await finalizar(d);
  assert.ok(!d.st.enviado && !d.st.postados.length);
  assert.match(d.st.editado.content, /pronto \(só você vê\)\. Texto para copiar:\n```\n<:assembleia:\d+> \*\*\| ASSEMBLEIA NACIONAL\*\*/); assert.deepEqual(Object.keys(d.st.editado.arq), ['pl_n00720122006.pdf']);
});

test('/projeto mensagem: privado em partes para copiar (sem e com Nitro); público posta em mensagens de até 2.000', async () => {
  let d = discord(); await roda(form('0:m:0', CAMPOS), d); await finalizar(d);
  const n = d.st.seguintes.length; assert.ok(n >= 2); assert.ok(d.st.seguintes.every(s => s.flags === 64 && s.embeds[0].description.length - 8 <= 2000));
  assert.match(d.st.seguintes[0].embeds[0].description, /^```\n<:assembleia:\d+> \*\*\| ASSEMBLEIA NACIONAL\*\*\n-# Gabinete da Deputada Maria Souza/);
  assert.match(d.st.seguintes.at(-1).embeds[0].description, /\*MARIA SOUZA\*\nDeputada Federal — RS\n```$/);
  let d2 = discord(); await roda(form('0:m:1', CAMPOS), d2); await finalizar(d2); assert.ok(d2.st.seguintes.length < n);
  let d3 = discord(); await roda(form('1:a:1', CAMPOS), d3); await finalizar(d3);
  assert.deepEqual(Object.keys(d3.st.enviado.arq), ['pl_n00120122006.pdf']); assert.ok([d3.st.enviado, ...d3.st.postados].every(x => x.content.length <= 2000));
  assert.match(d3.st.editado.content, /publicado em <#CPROJ> em \d+ mensagem\(ns\), com o PDF/);
});
