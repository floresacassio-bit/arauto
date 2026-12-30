import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { trataInteracao } from '../src/interacoes.js';
import { COMANDOS } from '../src/comandos.js';
import { TIPOS, autoridadeDe, assinantesDe, numeroEDataManual, numeroEDataTxt, tituloAto, fechoAto, nomeArquivo, artigosDe, fundamento, comVigencia, referendas, proximoNumero, prefixoArt, independencia, republica } from '../src/atos/modelo.js';
import { confereIA, organizaComIA } from '../src/atos/ia.js';
import { montaRascunho, podeAto } from '../src/atos/fluxo.js';
import { geraPdf, montaAto } from '../src/atos/pdf.js';
import { SCRIPT } from '../src/atos/ferramenta.js';
import { validaAssinaturaPronta } from '../src/atos/assinatura.js';
import worker from '../src/index.js';

const D = { ano: 2006, mes: 3, dia: 10 };

test('título, fecho e nome do arquivo seguem o modelo do Decreto nº 25', () => {
  assert.equal(tituloAto('decreto', 25, D), 'DECRETO N° 25, DE 10 DE MARÇO DE 2006.');
  assert.equal(fechoAto(D), 'Brasília, 10 de março de 2006; 185º da Independência e 118º da República.');
  assert.equal(nomeArquivo('decreto', 25, D), 'decreto_n2510032006.pdf');
  assert.equal(tituloAto('decreto', 6, { ano: 2004, mes: 5, dia: 13 }), 'DECRETO N° 06, DE 13 DE MAIO DE 2004.');
  assert.deepEqual([2002, 2003, 2006].map(a => [independencia(a), republica(a)]), [[181, 114], [182, 115], [185, 118]]);
});
test('dia 1 sai com ordinal e artigos 10+ com ponto', () => { assert.equal(tituloAto('decreto', 3, { ano: 2003, mes: 1, dia: 1 }), 'DECRETO N° 03, DE 1º DE JANEIRO DE 2003.'); assert.equal(prefixoArt(9), 'Art. 9°'); assert.equal(prefixoArt(10), 'Art. 10.'); });
test('próximo número: maior já publicado (arquivos e títulos, decreto e portaria juntos) + 1', () => {
  const m = [{ attachments: [{ filename: 'decreto_n2510032006.pdf' }] }, { content: '**PORTARIA N° 19**' }, { attachments: [{ filename: 'decreto_n0613052004.docx' }] }, { content: 'oi' }];
  assert.equal(proximoNumero(m, 0), 26); assert.equal(proximoNumero([], 25), 26); assert.equal(proximoNumero([], 0), 1); assert.equal(proximoNumero(m, 40), 41);
});
test('corpo: respeita "Art. N", agrega parágrafos e junta linhas soltas', () => {
  assert.deepEqual(artigosDe('Art. 1º Fica nomeado X.\nArt. 2° O nomeado toma posse.\n§ 1º No prazo de 30 dias.\ncontinua a frase.'), [{ texto: 'Fica nomeado X.', extras: [] }, { texto: 'O nomeado toma posse. continua a frase.', extras: ['§ 1º No prazo de 30 dias.'] }]);
  assert.deepEqual(artigosDe('Fica instituído o programa.'), [{ texto: 'Fica instituído o programa.', extras: [] }]);
});
test('fundamento: sempre termina em decreta:/resolve:', () => {
  assert.equal(fundamento('O Presidente da República, no uso da atribuição que lhe confere o art. 93, resolve:'), 'no uso da atribuição que lhe confere o art. 93, resolve:');
  assert.equal(fundamento('no uso da atribuição do art. 84'), 'no uso da atribuição do art. 84, decreta:');
  assert.equal(fundamento(''), 'no uso de suas atribuições, decreta:');
});
test('vigência: acrescenta só se faltar', () => {
  assert.equal(comVigencia([{ texto: 'Fica X.', extras: [] }]).artigos.length, 2);
  assert.equal(comVigencia([{ texto: 'Fica X.', extras: [] }]).artigos[1].texto, 'Este Decreto entra em vigor na data de sua publicação.');
  assert.equal(comVigencia([{ texto: 'Este Decreto entra em vigor nos termos do art. 22 da lei.', extras: [] }]).acrescentou, false);
});
test('referenda: nome em maiúsculas e cargo', () => assert.deepEqual(referendas('Luiz Inácio Lula da Silva - Chefe de Governo\nFulano'), [{ nome: 'LUIZ INÁCIO LULA DA SILVA', cargo: 'Chefe de Governo' }, { nome: 'FULANO', cargo: '' }]));

// ---- IA ----
const entrada = { ementa: '', fundamento: '', corpo: 'nomeia Fulano para o cargo X, com posse em 30 dias' };
const boa = { ementa: 'Nomeia Fulano para o cargo X.', fundamento: '', artigos: [{ texto: 'Fica nomeado Fulano para o cargo X.', extras: [] }, { texto: 'A posse ocorrerá em 30 dias.', extras: [] }] };
test('conferência da IA: aceita o fiel, rejeita número inventado e texto inflado', () => {
  assert.ok(confereIA(entrada, boa));
  assert.equal(confereIA(entrada, { ...boa, artigos: [{ texto: 'A posse ocorrerá em 45 dias.', extras: [] }] }), null);
  assert.equal(confereIA(entrada, { ...boa, artigos: [{ texto: 'x '.repeat(400), extras: [] }] }), null);
  assert.equal(confereIA(entrada, { ementa: 'a', artigos: [] }), null);
  assert.ok(confereIA({ ...entrada, corpo: 'a\n§ 1º b' }, { ementa: 'E.', fundamento: '', artigos: [{ texto: 'a', extras: ['§ 1º b'] }] }));   // marcador do § não conta como número novo
});
const iaFalsa = resp => ({ run: async () => resp });
test('organizaComIA lê os dois formatos de resposta, com cerca de código, e ignora lixo', async () => {
  const txt = '```json\n' + JSON.stringify(boa) + '\n```';
  assert.equal((await organizaComIA(iaFalsa({ choices: [{ message: { content: txt } }] }), entrada)).ok, true);
  assert.equal((await organizaComIA(iaFalsa({ response: JSON.stringify(boa) }), entrada)).ok, true);
  assert.equal((await organizaComIA(iaFalsa({ response: 'desculpe, não posso' }), entrada)).ok, false);
  assert.equal((await organizaComIA({ run: async () => { throw new Error('limite diário'); } }, entrada)).ok, false);
  assert.equal((await organizaComIA(undefined, entrada)).ok, false);
});
test('IA lenta: desiste em tempo e o bot segue sem ela', async () => {
  const lenta = { run: () => new Promise(ok => setTimeout(() => ok({ response: JSON.stringify(boa) }), 500)) };
  const t0 = Date.now(), r = await organizaComIA(lenta, entrada, { limiteMs: 50 });
  assert.equal(r.ok, false); assert.match(r.motivo, /demorou/); assert.ok(Date.now() - t0 < 400);
});
const PRESI = { roles: ['1357867220675334227'] };
test('rascunho: com IA usa a organização dela; se falhar, formata o texto do jogador e avisa', async () => {
  let r = await montaRascunho({ AI: iaFalsa({ response: JSON.stringify(boa) }) }, entrada, true, { membro: PRESI });
  assert.equal(r.usouIA, true); assert.equal(r.ato.ementa, 'Nomeia Fulano para o cargo X.'); assert.ok(r.avisos.some(a => /ementa foi sugerida/.test(a)));
  r = await montaRascunho({ AI: iaFalsa({ response: 'lixo' }) }, { ...entrada, ementa: 'Nomeia Fulano' }, true, { membro: PRESI });
  assert.equal(r.usouIA, false); assert.equal(r.ato.ementa, 'Nomeia Fulano.'); assert.ok(r.avisos.some(a => /sem a IA/.test(a))); assert.equal(r.ato.artigos.length, 2);   // 1 do jogador + vigência
  await assert.rejects(montaRascunho({}, entrada, false, { membro: PRESI }), /ementa/i);
});

// ---- PDF ----
const ato = montaAto({ numero: 25, data: D, ementa: 'Nomeia José Celso de Mello Filho para o cargo de Ministro do Supremo Tribunal Federal, na vaga do Ministro Sydney Sanches.', fundamento: 'no uso da atribuição que lhe confere o art. 93, resolve:', artigos: [{ texto: 'Fica nomeado JOSÉ CELSO DE MELLO FILHO.', extras: [] }, { texto: 'Este Decreto entra em vigor na data de sua publicação.', extras: [] }], assinante: { nome: 'JOSÉ SARNEY DE ARAÚJO COSTA', cargo: 'Presidente da República', padrao: true } });
test('PDF: A4, 2 páginas (data e assinatura na 2ª), com metadados', async () => {
  const bytes = await geraPdf(ato), doc = await PDFDocument.load(bytes);
  assert.equal(String.fromCharCode(...bytes.slice(0, 5)), '%PDF-'); assert.equal(doc.getPageCount(), 2);
  const { width, height } = doc.getPage(0).getSize(); assert.deepEqual([Math.round(width), Math.round(height)], [595, 842]);
  assert.match(doc.getTitle(), /Decreto nº 25/);
});
test('PDF: texto longo vira mais páginas, caracteres estranhos não derrubam, referenda aparece', async () => {
  const longo = montaAto({ ...ato, artigos: Array.from({ length: 14 }, (_, k) => ({ texto: 'Fica criado o programa número ' + k + ' ' + 'com finalidade ampla e descrita em detalhes. '.repeat(6), extras: ['§ 1º Parágrafo com emoji 😀 e “aspas”.'] })), referendas: [{ nome: 'LUIZ INÁCIO LULA DA SILVA', cargo: 'Chefe de Governo' }] });
  const doc = await PDFDocument.load(await geraPdf(longo));
  assert.ok(doc.getPageCount() >= 4);
});

// ---- Fluxo no Discord ----
const ENC = new TextEncoder(), hex = u => Buffer.from(u).toString('hex');
const par = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const env = { DISCORD_BOT_TOKEN: 'x', DISCORD_PUBLIC_KEY: hex(new Uint8Array(await webcrypto.subtle.exportKey('raw', par.publicKey))), DISCORD_APP_ID: 'BOT', CARGO_PRESIDENTE_ID: 'PRES', CARGOS_EXECUTIVO_IDS: 'MIN', ATOS_CANAL_ID: 'CATOS', ATOS_ULTIMO_NUMERO: '25', AI: iaFalsa({ response: JSON.stringify(boa) }), PAUSED: 'true', FROZEN_AT: '2026-12-09T21:00:00-03:00' };
const assinado = async obj => { const corpo = JSON.stringify(obj), carimbo = '1700000000', sig = new Uint8Array(await webcrypto.subtle.sign({ name: 'Ed25519' }, par.privateKey, ENC.encode(carimbo + corpo))); return new Request('https://x/interacoes', { method: 'POST', body: corpo, headers: { 'x-signature-ed25519': hex(sig), 'x-signature-timestamp': carimbo } }); };
function discord({ canalMsgs = [], envio = 200 } = {}) {
  const st = { chamadas: [], editado: null, enviado: null, arquivos: {} };
  const f = async (url, op = {}) => {
    const u = new URL(url), p = u.pathname.replace('/api/v10', ''), m = op.method || 'GET'; st.chamadas.push([m, p]);
    if (op.body instanceof FormData) { const pj = JSON.parse(op.body.get('payload_json')); const arq = {}; for (const [k, v] of op.body.entries()) if (k.startsWith('files[')) arq[v.name] = Buffer.from(await v.arrayBuffer()); if (m === 'PATCH') st.editado = { ...pj, arq }; else if (/\/webhooks\/BOT\/T$/.test(p)) st.reabrir = { ...pj, arq }; else { st.enviado = { ...pj, arq, p }; if (envio !== 200) return new Response('{"message":"Missing Access"}', { status: envio }); } return new Response('{}'); }
    if (m === 'PATCH') { st.editado = JSON.parse(op.body); return new Response('{}'); }
    if (m === 'POST' && /\/webhooks\/BOT\/T$/.test(p)) { (st.seguintes ||= []).push(JSON.parse(op.body)); return new Response('{}'); }
    if (m === 'POST' && /\/channels\/CATOS\/messages$/.test(p)) { (st.postados ||= []).push(JSON.parse(op.body)); return new Response('{}'); }
    if (/\/channels\/CATOS\/messages$/.test(p) && m === 'GET') return new Response(JSON.stringify(canalMsgs));
    if (u.host === 'cdn.test') return new Response(st.arquivos[u.pathname.slice(1)] || '', { status: st.arquivos[u.pathname.slice(1)] ? 200 : 404 });
    return new Response('{}', { status: 404 });
  };
  return { st, f };
}
const roda = async (obj0, d, e = env, sobre = null) => { const obj = sobre ? { ...obj0, member: sobre.member } : obj0; const pend = []; const r = await trataInteracao(await assinado(obj), e, { waitUntil: p => pend.push(p) }, d.f); const corpo = await r.json(); await Promise.all(pend); return corpo; };
const base = { application_id: 'BOT', token: 'T', guild_id: 'G', channel_id: 'C1', member: { roles: ['PRES'], nick: 'Pres', user: { id: 'M1', username: 'p' } } };
const comp = o => Object.entries(o).map(([k, v]) => ({ type: 1, components: [{ type: 4, custom_id: k, value: v }] }));
const formEnviado = (campos, extra = {}) => ({ ...base, type: 5, data: { custom_id: 'ato:form:' + (extra.tipo || 'decreto') + ':1:' + (extra.privado ? 0 : 1), components: comp(campos) }, ...extra });

test('o comando /ato está registrado e o antigo /decreto não existe mais (obrigatórias antes das opcionais)', () => {
  const a = COMANDOS.find(x => x.name === 'ato'); assert.equal(COMANDOS.find(x => x.name === 'decreto'), undefined);
  assert.deepEqual(a.options.map(o => o.name), ['tipo', 'ia', 'assinatura', 'publico', 'formato', 'nitro']); assert.equal(a.options[3].type, 5); assert.deepEqual(a.options[4].choices.map(c => c.value), ['p', 'm', 'a']); assert.equal(a.options[0].required, true); assert.deepEqual(a.options[0].choices.map(c => c.value), ['decreto', 'portaria', 'mensagem', 'oficio', 'instrucao']); assert.equal(a.options[2].type, 11);
  assert.ok(a.description.length <= 100);
});
test('permissão: Presidente e administração podem; os outros não', () => {
  assert.equal(podeAto({ roles: ['PRES'] }, env), true); assert.equal(podeAto({ roles: ['1357867220675334227'] }, env), true); assert.equal(podeAto({ roles: ['QUALQUER'] }, env), false); assert.equal(podeAto({ roles: ['PRES'] }, {}), false);
  assert.equal(podeAto({ roles: ['MIN'] }, { CARGOS_EXECUTIVO_IDS: 'XX, MIN' }), true); assert.equal(podeAto({ roles: ['MIN'] }, { CARGOS_EXECUTIVO_IDS: 'XX' }), false);
});
test('formulário respeita os limites do Discord (rótulo 45, placeholder 100, título 45)', async () => {
  const d = discord(), r = await roda({ ...base, type: 2, data: { type: 1, name: 'ato', options: [{ name: 'tipo', type: 3, value: 'decreto' }] } }, d); assert.ok(r.data.title.length <= 45);
  for (const l of r.data.components) { const c = l.components[0]; assert.ok(c.label.length <= 45, c.label); assert.ok(!c.placeholder || c.placeholder.length <= 100, c.placeholder); }
});
test('/ato abre o formulário; quem não pode recebe recusa só para ele', async () => {
  const T = { name: 'tipo', type: 3, value: 'decreto' };
  const d = discord(); let r = await roda({ ...base, type: 2, data: { type: 1, name: 'ato', options: [T] } }, d);
  assert.equal(r.type, 9); assert.equal(r.data.custom_id, 'ato:form:decreto:1:0:p:0'); assert.equal(r.data.components.length, 5);
  r = await roda({ ...base, member: { roles: ['X'] }, type: 2, data: { type: 1, name: 'ato', options: [T] } }, d); assert.equal(r.type, 4); assert.equal(r.data.flags, 64); assert.match(r.data.content, /não tem permissão/);
  r = await roda({ ...base, type: 2, data: { type: 1, name: 'ato', options: [T, { name: 'ia', type: 5, value: false }] } }, d); assert.equal(r.data.custom_id, 'ato:form:decreto:0:0:p:0');
});
test('formulário enviado → prévia em PDF (número 26, data congelada 20/12/2006) com os botões', async () => {
  const d = discord(); const r = await roda(formEnviado({ ementa: '', fundamento: '', corpo: entrada.corpo, assinam: '' }), d);
  assert.equal(r.type, 5); assert.equal(r.data.flags, 64);
  const e = d.st.editado; assert.match(e.content, /DECRETO N° 26, DE 20 DE DEZEMBRO DE 2006\./); assert.match(e.content, /<#CATOS>/); assert.deepEqual(e.components[0].components.map(c => c.custom_id), ['ato:pub', 'ato:edit', 'ato:mais', 'ato:nd', 'ato:can']);
  assert.deepEqual(Object.keys(e.arq), ['previa_decreto_n2620122006.pdf', 'rascunho.json']); assert.match(e.content, /assinados por \*\*JOSÉ SARNEY DE ARAÚJO COSTA\*\*/); assert.match(e.content, /<:presidente_bandeira:\d+> \*\*\| PRESIDÊNCIA DA REPÚBLICA\*\*/);
  const rasc = JSON.parse(e.arq['rascunho.json']); assert.equal(rasc.usouIA, true); assert.equal(rasc.ato.artigos.length, 3);
  assert.equal((await PDFDocument.load(e.arq['previa_decreto_n2620122006.pdf'])).getPageCount(), 2);
});
test('número vem do canal quando há atos mais novos que a configuração', async () => {
  const d = discord({ canalMsgs: [{ attachments: [{ filename: 'decreto_n3010122006.pdf' }] }] }); await roda(formEnviado({ ementa: 'Nomeia Fulano', fundamento: '', corpo: 'Art. 1º Fica nomeado Fulano.', assinam: '' }), d, { ...env, AI: undefined });
  assert.match(d.st.editado.content, /DECRETO N° 31,/); 
});
test('sem ementa e sem IA: erro claro, nada de prévia', async () => {
  const d = discord(); await roda(formEnviado({ ementa: '', fundamento: '', corpo: 'Fica instituído X.', assinam: '' }), d, { ...env, AI: undefined });
  assert.match(d.st.editado.content, /❌.*ementa/i); assert.deepEqual(d.st.editado.components, []);
});
test('Publicar: lê o rascunho da prévia, posta o PDF no canal e confirma só para o autor', async () => {
  const d = discord(); await roda(formEnviado({ ementa: 'Nomeia Fulano', fundamento: '', corpo: 'Art. 1º Fica nomeado Fulano.', assinam: 'Referenda: Lula - Chefe de Governo' }), d, { ...env, AI: undefined });
  d.st.arquivos['rascunho.json'] = d.st.editado.arq['rascunho.json'];
  const msg = { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }] };
  const r = await roda({ ...base, type: 3, data: { custom_id: 'ato:pub' }, message: msg }, d);
  assert.equal(r.type, 7); assert.match(r.data.content, /Gerando o ato final/);
  assert.equal(d.st.enviado.p, '/channels/CATOS/messages'); assert.match(d.st.enviado.content, /^<:Brasao_brasil:\d+> \*\*\| REPÚBLICA FEDERAL DO BRASIL\*\*\n<:presidente_bandeira:\d+> \*\*\| PRESIDÊNCIA DA REPÚBLICA\*\*\n<:constituicao:\d+> \*\*\| DECRETO N° 26, DE 20 DE DEZEMBRO DE 2006\*\*\n\n\*Nomeia Fulano\.\*\n\n\(EM ANEXO\)\n\n\*Brasília, 20 de dezembro de 2006\.\*\n\n🖊️ \*Assinado\*\n\*\*JOSÉ SARNEY DE ARAÚJO COSTA\*\*\nPresidente da República$/); assert.deepEqual(d.st.enviado.allowed_mentions, { parse: [] });
  assert.deepEqual(Object.keys(d.st.enviado.arq), ['decreto_n2620122006.pdf']); assert.match(d.st.editado.content, /✅.*publicado em <#CATOS>\.\nTexto para copiar:\n```\n<:Brasao_brasil/); assert.deepEqual(Object.keys(d.st.editado.arq), ['decreto_n2620122006.pdf']);
});
test('Publicar sem permissão no canal: mensagem explica o que falta', async () => {
  const d = discord({ envio: 403 }); await roda(formEnviado({ ementa: 'Nomeia Fulano', fundamento: '', corpo: 'Fica nomeado Fulano.', assinam: '' }), d, { ...env, AI: undefined });
  d.st.arquivos['rascunho.json'] = d.st.editado.arq['rascunho.json'];
  await roda({ ...base, type: 3, data: { custom_id: 'ato:pub' }, message: { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }] } }, d);
  assert.match(d.st.editado.content, /❌.*Anexar arquivos/);
});
test('Editar reabre o formulário com o que foi digitado; Cancelar não publica nada', async () => {
  const d = discord(); await roda(formEnviado({ ementa: 'Nomeia Fulano', fundamento: 'no uso de X', corpo: 'Fica nomeado Fulano.', assinam: '' }), d, { ...env, AI: undefined });
  d.st.arquivos['rascunho.json'] = d.st.editado.arq['rascunho.json'];
  const msg = { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }] };
  let r = await roda({ ...base, type: 3, data: { custom_id: 'ato:edit' }, message: msg }, d); assert.equal(r.type, 9);
  assert.equal(r.data.components[0].components[0].value, 'Nomeia Fulano'); assert.equal(r.data.components[2].components[0].value, 'Fica nomeado Fulano.');
  r = await roda({ ...base, type: 3, data: { custom_id: 'ato:can' }, message: msg }, d); assert.equal(r.type, 7); assert.equal(d.st.enviado, null);
});
test('os outros comandos continuam só para a administração', async () => {
  const d = discord(); const r = await roda({ ...base, type: 2, data: { type: 1, name: 'cidadaos', options: [] } }, d); assert.equal(r.type, 4); assert.match(r.data.content, /administração/);
});

test('número e data à mão: vários formatos e erros claros', () => {
  assert.deepEqual(numeroEDataManual('26, 20/12/2006'), { data: { dia: 20, mes: 12, ano: 2006 }, numero: 26 });
  assert.deepEqual(numeroEDataManual('nº 7 de 1º de março de 2005'), { data: { dia: 1, mes: 3, ano: 2005 }, numero: 7 });
  assert.deepEqual(numeroEDataManual('12'), { numero: 12 }); assert.deepEqual(numeroEDataManual(''), {});
  assert.match(numeroEDataManual('31/02/2006').erro, /não existe/); assert.match(numeroEDataManual('abc').erro, /Não entendi/); assert.match(numeroEDataManual('0').erro, /entre 1 e 9999/);
  assert.equal(numeroEDataTxt({ numero: 5, data: { dia: 3, mes: 2, ano: 2004 } }), '5, 03/02/2004');
});
test('formulário com Nº e data: a prévia e a publicação usam o que foi digitado', async () => {
  const d = discord({ canalMsgs: [{ attachments: [{ filename: 'decreto_n2710122006.pdf' }] }] });
  await roda(formEnviado({ ementa: 'Nomeia Fulano', fundamento: '', corpo: 'Fica nomeado Fulano.', assinam: '', numdata: '27, 05/03/2006' }), d, { ...env, AI: undefined });
  assert.match(d.st.editado.content, /DECRETO N° 27, DE 5 DE MARÇO DE 2006\./); assert.match(d.st.editado.content, /definidos por você/); assert.match(d.st.editado.content, /Já existe um ato nº 27/);
  assert.ok(Object.keys(d.st.editado.arq).includes('previa_decreto_n2705032006.pdf'));
  d.st.arquivos['rascunho.json'] = d.st.editado.arq['rascunho.json'];
  await roda({ ...base, type: 3, data: { custom_id: 'ato:pub' }, message: { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }] } }, d, { ...env, AI: undefined });
  assert.deepEqual(Object.keys(d.st.enviado.arq), ['decreto_n2705032006.pdf']); assert.match(d.st.enviado.content, /\| DECRETO N° 27, DE 5 DE MARÇO DE 2006\*\*/);
});
test('campo Nº e data inválido: recusa na hora, sem apagar nada', async () => {
  const d = discord(); const r = await roda(formEnviado({ ementa: 'X', fundamento: '', corpo: 'Fica X.', assinam: '', numdata: '31/02/2006' }), d);
  assert.equal(r.type, 4); assert.match(r.data.content, /não existe/); assert.equal(d.st.editado, null);
});
test('botão "Nº e data": abre a janelinha e atualiza a prévia; vazio volta ao automático', async () => {
  const d = discord(); await roda(formEnviado({ ementa: 'Nomeia Fulano', fundamento: '', corpo: 'Fica nomeado Fulano.', assinam: '' }), d, { ...env, AI: undefined });
  d.st.arquivos['rascunho.json'] = d.st.editado.arq['rascunho.json'];
  const msg = { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }] };
  let r = await roda({ ...base, type: 3, data: { custom_id: 'ato:nd' }, message: msg }, d, { ...env, AI: undefined });
  assert.equal(r.type, 9); assert.equal(r.data.custom_id, 'ato:ndform'); assert.equal(r.data.components.length, 2);
  r = await roda({ ...base, type: 5, data: { custom_id: 'ato:ndform', components: comp({ numero: '40', data: '15/01/2007' }) }, message: msg }, d, { ...env, AI: undefined });
  assert.equal(r.type, 6); assert.match(d.st.editado.content, /DECRETO N° 40, DE 15 DE JANEIRO DE 2007\./);
  d.st.arquivos['rascunho.json'] = d.st.editado.arq['rascunho.json'];
  await roda({ ...base, type: 5, data: { custom_id: 'ato:ndform', components: comp({ numero: '', data: '' }) }, message: msg }, d, { ...env, AI: undefined });
  assert.match(d.st.editado.content, /DECRETO N° 26, DE 20 DE DEZEMBRO DE 2006\./); assert.match(d.st.editado.content, /automáticos/);
  r = await roda({ ...base, type: 5, data: { custom_id: 'ato:ndform', components: comp({ numero: 'x', data: '' }) }, message: msg }, d, { ...env, AI: undefined }); assert.equal(r.type, 4);
});
test('com o relógio em pausa sem data, a data à mão resolve', async () => {
  const d = discord(); await roda(formEnviado({ ementa: 'X', fundamento: '', corpo: 'Fica X.', assinam: '', numdata: '03/02/2004' }), d, { ...env, AI: undefined, PAUSED: undefined, FROZEN_AT: undefined });
  assert.match(d.st.editado.content, /DE 3 DE FEVEREIRO DE 2004\./);
});

// ---- IA: casos que falhavam ----
test('IA: número por extenso no texto vale como dígito na resposta ("quinze" → 15)', () => {
  const ent = { ementa: '', fundamento: '', corpo: 'população com quinze anos ou mais; relatório a cada seis meses; vinte e cinco municípios' };
  assert.ok(confereIA(ent, { ementa: 'Dispõe.', fundamento: '', artigos: [{ texto: 'População com 15 anos ou mais, relatório a cada 6 meses, 25 municípios.', extras: [] }] }));
  assert.equal(confereIA(ent, { ementa: 'Dispõe.', fundamento: '', artigos: [{ texto: 'Prazo de 90 dias.', extras: [] }] }), null);
});
test('IA: "Art. 1º" escrito pela IA é removido; artigos como texto puro são aceitos', () => {
  const r = confereIA({ ementa: '', fundamento: '', corpo: 'Art. 1º Fica X.\nArt. 2º Fica Y.' }, { ementa: 'E.', fundamento: '', artigos: ['Art. 1º Fica X.', { text: 'Art. 2º Fica Y.' }] });
  assert.deepEqual(r.artigos.map(a => a.texto), ['Fica X.', 'Fica Y.']);
});
test('IA: resposta vazia por raciocínio, JSON no campo de raciocínio e motivos claros', async () => {
  let r = await organizaComIA(iaFalsa({ choices: [{ message: { content: null }, finish_reason: 'length' }] }), entrada);
  assert.equal(r.ok, false); assert.match(r.motivo, /vazia.*length.*pensando/);
  r = await organizaComIA(iaFalsa({ choices: [{ message: { content: null, reasoning_content: 'pensando...' }, finish_reason: 'length' }] }), entrada); assert.match(r.motivo, /não veio em JSON.*cortada/);
  r = await organizaComIA(iaFalsa({ choices: [{ message: { content: '', reasoning_content: JSON.stringify(boa) } }] }), entrada); assert.equal(r.ok, true);
  r = await organizaComIA(iaFalsa({ choices: [{ message: { content: [{ type: 'text', text: JSON.stringify(boa) }] } }] }), entrada); assert.equal(r.ok, true);
  r = await organizaComIA(iaFalsa({ response: 'sem json' }), entrada); assert.match(r.motivo, /não veio em JSON/);
  r = await organizaComIA(iaFalsa({ response: JSON.stringify({ ...boa, artigos: [{ texto: 'em 99 dias' }] }) }), entrada); assert.match(r.motivo, /número que você não escreveu/);
});
test('IA: o pedido desliga o raciocínio e dá folga de tokens', async () => {
  let pedido; await organizaComIA({ run: async (m, p) => { pedido = { m, p }; return { response: JSON.stringify(boa) }; } }, entrada);
  assert.equal(pedido.m, '@cf/google/gemma-4-26b-a4b-it'); assert.deepEqual(pedido.p.chat_template_kwargs, { enable_thinking: false }); assert.ok(pedido.p.max_completion_tokens >= 2000);
});

// ================= Tipos de ato, quem assina e assinatura =================
const { tiraFundo, pngCinza } = new Function(SCRIPT + '; return { tiraFundo, pngCinza };')();
// foto fictícia: papel claro com sombra e um traço azul-escuro
const foto = (w = 400, h = 150, fundoRGB = null) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = (y * w + x) * 4, v = 215 + 35 * (x / w), tr = Math.abs(y - (60 + 30 * Math.sin(x / 25))) < 2.5 && x > 40 && x < 360; const c = tr ? [20, 30, 110] : fundoRGB || [v, v, v]; d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255; } return d; };
const assinaturaPronta = async () => { const r = tiraFundo(foto(), 400, 150); return pngCinza(r.alfa, r.w, r.h, r.tinta); };
const PNG = await assinaturaPronta();

test('ferramenta de assinatura: tira o fundo claro com sombra, acha a cor da tinta e recorta', () => {
  const r = tiraFundo(foto(), 400, 150);
  assert.equal(r.removeuFundo, true); assert.deepEqual(r.tinta, [20, 30, 110]); assert.ok(r.w < 400 && r.w > 300 && r.h < 90);
  assert.equal(r.alfa[0], 0);                       // canto = papel = transparente
  assert.ok(Math.max(...r.alfa) > 240);             // o traço fica opaco
  assert.ok(r.alfa.filter(v => v > 200).length < r.alfa.length * 0.2);   // e é só o traço
});
test('ferramenta de assinatura: PNG que já é transparente é aproveitado; fundo colorido e imagem vazia são recusados com explicação', () => {
  const w = 60, h = 30, d = new Uint8ClampedArray(w * h * 4); for (let y = 10; y < 14; y++) for (let x = 5; x < 55; x++) { const k = (y * w + x) * 4; d[k] = 0; d[k + 1] = 0; d[k + 2] = 0; d[k + 3] = 255; }
  const r = tiraFundo(d, w, h); assert.equal(r.removeuFundo, false); assert.ok(r.w >= 50);
  assert.throws(() => tiraFundo(foto(400, 150, [30, 120, 200]), 400, 150), /não é branco nem claro/);
  assert.throws(() => tiraFundo(foto(400, 150, [250, 250, 250]).map((v, k) => k % 4 === 3 ? 255 : 250), 400, 150), /Não encontrei traços/);
});
test('assinatura pronta: o bot aceita só o formato da ferramenta', () => {
  const v = validaAssinaturaPronta(PNG, 'https://x'); assert.deepEqual(v.tinta, [20, 30, 110]); assert.ok(v.w > 300);
  assert.throws(() => validaAssinaturaPronta(new Uint8Array([1, 2, 3]), 'https://x'), /Arquivo de assinatura inválido.*https:\/\/x\/assinatura/);
  assert.throws(() => validaAssinaturaPronta(new Uint8Array(500).fill(7), 'https://x'), /não é uma assinatura pronta/);
  const colorido = Uint8Array.from(PNG); colorido[25] = 2;   // tipo de cor RGB no cabeçalho: formato errado
  assert.throws(() => validaAssinaturaPronta(colorido, 'https://x'), /não está no formato do bot|não é uma assinatura pronta/);
  assert.throws(() => validaAssinaturaPronta(new Uint8Array(2 * 1024 * 1024), 'https://x'), /grande demais/);
});

test('tipos: nomes de arquivo e títulos de cada série', () => {
  assert.equal(nomeArquivo('portaria', 19, { ano: 2005, mes: 3, dia: 2 }), 'portaria_n1902032005.pdf');
  assert.equal(nomeArquivo('mensagem', 12, { ano: 2004, mes: 12, dia: 14 }), 'mensagem_n1214122004.pdf');
  assert.equal(tituloAto('oficio', 14, D), 'OFÍCIO N° 14, DE 10 DE MARÇO DE 2006.'); assert.equal(tituloAto('instrucao', 1, D), 'INSTRUÇÃO NORMATIVA N° 01, DE 10 DE MARÇO DE 2006.');
  assert.equal(fechoAto(D, 'portaria'), 'Brasília, 10 de março de 2006.'); assert.match(fechoAto(D, 'mensagem'), /185º da Independência/);
});
test('numeração por série: decreto e portaria juntos; mensagem, ofício e instrução separados', () => {
  const m = [{ attachments: [{ filename: 'decreto_n2510032006.pdf' }] }, { content: '**PORTARIA N° 31**' }, { attachments: [{ filename: 'mensagem_n1214122004.pdf' }] }, { content: '**OFÍCIO N° 014**' }];
  assert.equal(proximoNumero(m, 0, 'decreto'), 32); assert.equal(proximoNumero(m, 0, 'portaria'), 32); assert.equal(proximoNumero(m, 0, 'mensagem'), 13); assert.equal(proximoNumero(m, 0, 'oficio'), 15); assert.equal(proximoNumero(m, 0, 'instrucao'), 1); assert.equal(proximoNumero(m, 5, 'instrucao'), 6);
});
test('preâmbulo: gênero da autoridade pelo cargo; sem cargo em portaria é erro; decreto usa o Presidente por padrão', () => {
  assert.equal(autoridadeDe('portaria', 'Ministra da Justiça'), 'A MINISTRA DA JUSTIÇA'); assert.equal(autoridadeDe('portaria', 'Ministro da Fazenda'), 'O MINISTRO DA FAZENDA');
  assert.equal(autoridadeDe('decreto', ''), 'O PRESIDENTE DA REPÚBLICA'); assert.equal(autoridadeDe('portaria', ''), null);
  assert.deepEqual(assinantesDe('Ana Lima - Ministra da Justiça\nReferenda: Beto Souza - Ministro da Fazenda'), { assina: { nome: 'ANA LIMA', cargo: 'Ministra da Justiça' }, referendas: [{ nome: 'BETO SOUZA', cargo: 'Ministro da Fazenda' }] });
  assert.equal(assinantesDe('Referenda: Beto - Ministro').assina, null);
});

const MEMBRO_MIN = { roles: ['MIN'], nick: 'Ana Lima', user: { id: 'M2', username: 'ana' } };
const doMin = { ...base, member: MEMBRO_MIN };
test('portaria de um ministro: precisa do cargo; com ele, preâmbulo no feminino e série própria dos atos', async () => {
  const d = discord({ canalMsgs: [{ content: '**DECRETO N° 30**' }] });
  await roda(formEnviado({ ementa: 'Designa servidor', fundamento: '', corpo: 'Fica designado Fulano.', assinam: '' }, { tipo: 'portaria' }), d, { ...env, AI: undefined }, doMin);
  assert.match(d.st.editado.content, /❌.*cargo de quem assina/);
  const d2 = discord({ canalMsgs: [{ content: '**DECRETO N° 30**' }] });
  await roda(formEnviado({ ementa: 'Designa servidor', fundamento: '', corpo: 'Fica designado Fulano.', assinam: 'Ana Lima - Ministra da Justiça' }, { tipo: 'portaria' }), d2, { ...env, AI: undefined }, doMin);
  assert.match(d2.st.editado.content, /PORTARIA N° 31, DE 20 DE DEZEMBRO DE 2006\./); assert.match(d2.st.editado.content, /assinados por \*\*ANA LIMA\*\*/); assert.match(d2.st.editado.content, /Sem imagem de assinatura/);
  const rasc = JSON.parse(d2.st.editado.arq['rascunho.json']); assert.equal(rasc.tipo, 'portaria'); assert.deepEqual(rasc.assinante, { nome: 'ANA LIMA', cargo: 'Ministra da Justiça', padrao: false, imagem: false }); assert.match(rasc.ato.fundamento, /resolve:$/);
  assert.deepEqual(Object.keys(d2.st.editado.arq), ['previa_portaria_n3120122006.pdf', 'rascunho.json']);
});
test('a assinatura embutida do Presidente só vale para o Presidente (ou administração)', async () => {
  const d = discord(); await roda(formEnviado({ ementa: 'Nomeia Fulano', fundamento: '', corpo: 'Fica nomeado Fulano.', assinam: 'José Sarney de Araújo Costa - Presidente da República' }), d, { ...env, AI: undefined }, doMin);
  assert.match(d.st.editado.content, /só é aplicada por quem tem o cargo de Presidente/); assert.equal(JSON.parse(d.st.editado.arq['rascunho.json']).assinante.padrao, false);
  const d2 = discord(); await roda(formEnviado({ ementa: 'Nomeia Fulano', fundamento: '', corpo: 'Fica nomeado Fulano.', assinam: '' }), d2, { ...env, AI: undefined });
  assert.equal(JSON.parse(d2.st.editado.arq['rascunho.json']).assinante.padrao, true);
  const d3 = discord(); await roda(formEnviado({ ementa: 'Nomeia Fulano', fundamento: '', corpo: 'Fica nomeado Fulano.', assinam: 'Maria Souza - Presidente do Conselho de Ministros' }), d3, { ...env, AI: undefined });   // outra pessoa no lugar do Presidente
  const r3 = JSON.parse(d3.st.editado.arq['rascunho.json']); assert.equal(r3.assinante.nome, 'MARIA SOUZA'); assert.equal(r3.assinante.padrao, false);
});
test('mensagem e ofício: parágrafos sem "Art.", sem vigência, número da própria série', async () => {
  const d = discord({ canalMsgs: [{ attachments: [{ filename: 'mensagem_n1214122004.pdf' }] }, { content: '**DECRETO N° 30**' }] });
  await roda(formEnviado({ ementa: 'Encaminha projeto de lei', fundamento: 'Senhores Membros da Assembleia Nacional,', corpo: 'Tenho a honra de encaminhar o projeto.\nSolicito urgência.', assinam: '' }, { tipo: 'mensagem' }), d, { ...env, AI: undefined });
  assert.match(d.st.editado.content, /MENSAGEM N° 13, DE 20 DE DEZEMBRO DE 2006\./);
  const rasc = JSON.parse(d.st.editado.arq['rascunho.json']); assert.equal(rasc.ato.artigos.length, 2); assert.equal(rasc.ato.fundamento, 'Senhores Membros da Assembleia Nacional,'); assert.ok(!rasc.avisos.some(a => /vigência/.test(a)));
  assert.equal((await PDFDocument.load(d.st.editado.arq['previa_mensagem_n1320122006.pdf'])).getPageCount() >= 1, true);
  const d2 = discord(); await roda(formEnviado({ ementa: 'Solicita informações', fundamento: '', corpo: 'Solicito informações sobre o convênio.', assinam: 'Ana Lima - Ministra da Justiça' }, { tipo: 'oficio' }), d2, { ...env, AI: undefined }, doMin);
  assert.match(d2.st.editado.content, /OFÍCIO N° 01,/);
});
test('PDF com assinatura enviada: a imagem entra no arquivo, em cima do nome, e o cargo aparece', async () => {
  const ass = validaAssinaturaPronta(PNG);
  const a = montaAto({ ...ato, tipo: 'portaria', fundamento: 'no uso de suas atribuições, resolve:', assinante: { nome: 'ANA LIMA', cargo: 'Ministra da Justiça', imagem: { alfaPng: ass.alfaPng, tinta: ass.tinta } } });
  const pdf = await geraPdf(a), doc = await PDFDocument.load(pdf);
  assert.ok(doc.getPageCount() >= 1); assert.match(Buffer.from(pdf).toString('latin1'), /RunLengthDecode/);
  const sem = await geraPdf(montaAto({ ...ato, tipo: 'portaria', fundamento: 'x, resolve:', assinante: { nome: 'ANA LIMA', cargo: 'Ministra da Justiça' } })); assert.doesNotMatch(Buffer.from(sem).toString('latin1'), /RunLengthDecode/);
  assert.throws(() => montaAto({ ...ato, tipo: 'portaria', assinante: { nome: 'ANA' } }), /cargo de quem assina/);
});
test('PDF cabe no limite de CPU do plano gratuito da Cloudflare (10 ms): mede o gerador já aquecido', async () => {
  const ass = validaAssinaturaPronta(PNG), a = montaAto({ ...ato, assinante: { nome: 'ANA', cargo: 'Ministra', imagem: { alfaPng: ass.alfaPng, tinta: ass.tinta } } });
  await geraPdf(a); const t0 = process.cpuUsage(); for (let k = 0; k < 10; k++) await geraPdf(a); const t = process.cpuUsage(t0), ms = (t.user + t.system) / 1000 / 10;
  assert.ok(ms < 8, `CPU por PDF: ${ms.toFixed(1)} ms`);
});

const MSGCONT = { attachments: [{ filename: 'assinatura.png', url: 'https://cdn.test/assinatura.png' }] };
const slash = (extra = {}) => ({ ...base, type: 2, data: { type: 1, name: 'ato', options: [{ name: 'tipo', type: 3, value: 'portaria' }], ...extra } });
test('/ato sem imagem abre o formulário do tipo escolhido; tipo inexistente é recusado', async () => {
  const d = discord(); let r = await roda(slash(), d); assert.equal(r.type, 9); assert.equal(r.data.custom_id, 'ato:form:portaria:1:0:p:0'); assert.match(r.data.title, /Portaria/);
  r = await roda({ ...base, type: 2, data: { type: 1, name: 'ato', options: [{ name: 'tipo', type: 3, value: 'lei' }] } }, d); assert.equal(r.type, 4);
  r = await roda({ ...doMin, type: 2, data: { type: 1, name: 'ato', options: [{ name: 'tipo', type: 3, value: 'mensagem' }, { name: 'ia', type: 5, value: false }] } }, d); assert.equal(r.data.custom_id, 'ato:form:mensagem:0:0:p:0');
  for (const t of Object.keys(TIPOS)) { const f = await roda({ ...base, type: 2, data: { type: 1, name: 'ato', options: [{ name: 'tipo', type: 3, value: t }] } }, d); for (const l of f.data.components) { const c = l.components[0]; assert.ok(c.label.length <= 45, c.label); assert.ok(!c.placeholder || c.placeholder.length <= 100, c.placeholder); } assert.ok(f.data.title.length <= 45); assert.ok(f.data.custom_id.length <= 100); }
});
test('/ato com assinatura: confere o arquivo, devolve "Continuar" com a imagem e o formulário usa a imagem na prévia e na publicação', async () => {
  const d = discord(); d.st.arquivos['sig.png'] = Buffer.from(PNG);
  let r = await roda(slash({ options: [{ name: 'tipo', type: 3, value: 'portaria' }, { name: 'assinatura', type: 11, value: 'A1' }], resolved: { attachments: { A1: { url: 'https://cdn.test/sig.png', size: PNG.length, filename: 'sig.png' } } } }), d, env);
  assert.equal(r.type, 5); assert.equal(r.data.flags, 64); assert.match(d.st.editado.content, /Assinatura recebida/); assert.deepEqual(Object.keys(d.st.editado.arq), ['assinatura.png']); assert.deepEqual(d.st.editado.components[0].components.map(c => c.custom_id), ['ato:cont:portaria:1:0:p:0', 'ato:can']);
  r = await roda({ ...base, type: 3, data: { custom_id: 'ato:cont:portaria:1:1:p:0' }, message: MSGCONT }, d); assert.equal(r.type, 9); assert.equal(r.data.custom_id, 'ato:form:portaria:1:1:p:0');
  d.st.arquivos['assinatura.png'] = Buffer.from(PNG);
  r = await roda(formEnviado({ ementa: 'Designa servidor', fundamento: '', corpo: 'Fica designado Fulano.', assinam: 'Ana Lima - Ministra da Justiça' }, { tipo: 'portaria', message: MSGCONT }), d, { ...env, AI: undefined });
  assert.equal(r.type, 6); assert.deepEqual(Object.keys(d.st.editado.arq).sort(), ['assinatura.png', 'previa_portaria_n2620122006.pdf', 'rascunho.json']); assert.ok(!/Sem imagem de assinatura/.test(d.st.editado.content));
  assert.match(Buffer.from(d.st.editado.arq['previa_portaria_n2620122006.pdf']).toString('latin1'), /RunLengthDecode/);
  d.st.arquivos['rascunho.json'] = d.st.editado.arq['rascunho.json'];
  await roda({ ...base, type: 3, data: { custom_id: 'ato:pub' }, message: { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }, ...MSGCONT.attachments] } }, d, { ...env, AI: undefined });
  assert.match(Buffer.from(d.st.enviado.arq['portaria_n2620122006.pdf']).toString('latin1'), /RunLengthDecode/);
});
test('/ato com imagem que não é a "assinatura pronta": explica como gerar na página do bot', async () => {
  const d = discord(); d.st.arquivos['foto.png'] = Buffer.from(new Uint8Array(400).fill(9));
  await roda(slash({ options: [{ name: 'tipo', type: 3, value: 'decreto' }, { name: 'assinatura', type: 11, value: 'A1' }], resolved: { attachments: { A1: { url: 'https://cdn.test/foto.png', size: 400, filename: 'foto.png' } } } }), d, env);
  assert.match(d.st.editado.content, /❌.*https:\/\/x\/assinatura/); assert.deepEqual(d.st.editado.components, []);
  const r = await roda(slash({ options: [{ name: 'tipo', type: 3, value: 'decreto' }, { name: 'assinatura', type: 11, value: 'A1' }], resolved: { attachments: { A1: { url: 'https://cdn.test/foto.png', size: 9e6, filename: 'foto.png' } } } }), d, env);
  assert.equal(r.type, 4); assert.match(r.data.content, /grande demais/);
});
test('Executivo (cargo configurado) usa /ato; quem não é do Executivo não', async () => {
  const d = discord(); let r = await roda({ ...doMin, type: 2, data: { type: 1, name: 'ato', options: [{ name: 'tipo', type: 3, value: 'portaria' }] } }, d); assert.equal(r.type, 9);
  r = await roda({ ...doMin, member: { roles: ['OUTRO'] }, type: 2, data: { type: 1, name: 'ato', options: [{ name: 'tipo', type: 3, value: 'portaria' }] } }, d); assert.equal(r.type, 4); assert.match(r.data.content, /Executivo/);
});
test('página /assinatura é servida pelo bot', async () => {
  const r = await worker.fetch(new Request('https://x/assinatura'), {}, { waitUntil() {} }); assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /text\/html/);
  const h = await r.text(); assert.match(h, /Assinatura para o bot/); assert.match(h, /ALRP-tinta/);
});

test('divulgação no Discord: cabeçalho e numeração de cada órgão (Presidência, PCM, ministério)', async () => {
  const { orgaoDe, divulgacao, numerosDe } = await import('../src/atos/modelo.js');
  assert.equal(orgaoDe('Presidente da República').tipo, 'presidencia');
  assert.equal(orgaoDe('Presidente do Conselho de Ministros').nome, 'PRESIDÊNCIA DO CONSELHO DE MINISTROS');
  assert.equal(orgaoDe('Ministro dos Recursos Naturais').nome, 'MINISTÉRIO DOS RECURSOS NATURAIS');
  assert.equal(orgaoDe('Ministra de Estado da Educação e Cultura').nome, 'MINISTÉRIO DA EDUCAÇÃO E CULTURA');
  const pcm = divulgacao({ tipo: 'decreto', numero: 18, data: { dia: 2, mes: 8, ano: 2005 }, ementa: 'Regulamenta a Lei nº 005.', assinante: { nome: 'Luiz Inácio Lula da Silva', cargo: 'Presidente do Conselho de Ministros' } });
  assert.match(pcm, /^<:Brasao_brasil:\d+> \*\*\| REPÚBLICA FEDERAL DO BRASIL\*\*\n<:premie:1553844957700423853> \*\*\| PRESIDÊNCIA DO CONSELHO DE MINISTROS\*\*\n<:constituicao:\d+> \*\*\| DECRETO 018\/2005\*\*\n\n\*Regulamenta a Lei nº 005\.\*/);
  assert.match(pcm, /\*\*LUIZ INÁCIO LULA DA SILVA\*\*\nPresidente do Conselho de Ministros$/);
  const port = divulgacao({ tipo: 'portaria', numero: 19, data: { dia: 3, mes: 8, ano: 2005 }, ementa: 'Determina o início das obras.', assinante: { nome: 'EDISON LOBÃO FILHO', cargo: 'Ministro dos Recursos Naturais' } });
  assert.match(port, /\n🏛️ \*\*\| MINISTÉRIO DOS RECURSOS NATURAIS\*\*\n<:constituicao:\d+> \*\*\| PORTARIA 019\/2005\*\*\n/);
  assert.deepEqual([...numerosDe([{ content: port }], 'portaria')], [19]);   // a numeração continua lendo o canal
});

test('padrão privado: "Finalizar" não posta no canal; o autor recebe o texto para copiar e o PDF', async () => {
  const d = discord(); await roda(formEnviado({ ementa: 'Nomeia Fulano', fundamento: '', corpo: 'Art. 1º Fica nomeado Fulano.', assinam: '' }, { privado: true }), d, { ...env, AI: undefined });
  assert.equal(d.st.editado.components[0].components[0].label, 'Finalizar'); assert.match(d.st.editado.content, /só para você \(nada sai no canal\)/);
  d.st.arquivos['rascunho.json'] = d.st.editado.arq['rascunho.json'];
  await roda({ ...base, type: 3, data: { custom_id: 'ato:pub' }, message: { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }] } }, d);
  assert.ok(!d.st.enviado, 'não pode postar no canal');
  assert.match(d.st.editado.content, /✅ \*\*DECRETO N° 26.*pronto \(só você vê\)\. Texto para copiar:\n```\n<:Brasao_brasil/);
  assert.deepEqual(Object.keys(d.st.editado.arq), ['decreto_n2620122006.pdf']);
});


test('mensagem: modelo do servidor para Presidência (com considerandos e referenda), PCM e ministério', async () => {
  const { mensagemAto, divide } = await import('../src/atos/modelo.js');
  const pres = mensagemAto({ tipo: 'decreto', numero: 1, data: { dia: 5, mes: 3, ano: 2002 }, ementa: 'Nomeia Fulano.', fundamento: 'no uso da atribuição que lhe confere o art. 93, inciso IV, da Constituição da República Federal do Brasil, decreta:', considerandos: ['a aprovação da Assembleia Nacional', 'a vaga aberta'], artigos: [{ texto: 'Fica nomeado Fulano.', extras: ['Parágrafo único. A posse será em 30 dias.'] }, { texto: 'Este Decreto entra em vigor na data de sua publicação.', extras: [] }], assinante: { nome: 'José Sarney de Araújo Costa', cargo: 'Presidente da República' }, referendas: [{ nome: 'LUIZ INÁCIO LULA DA SILVA', cargo: 'Presidente do Conselho de Ministros' }] });
  assert.equal(pres, [
    '<:Brasao_brasil:1542621330816635042> **| REPÚBLICA FEDERAL DO BRASIL**', '<:presidente_bandeira:1553846106247397376> **| PRESIDÊNCIA DA REPÚBLICA**', '<:constituicao:1553846373307260969> **| DECRETO Nº 001/2002**', '',
    '*Nomeia Fulano.*', '',
    '**O PRESIDENTE DA REPÚBLICA**, no uso da atribuição que lhe confere o art. 93, inciso IV, da Constituição da República Federal do Brasil,', '',
    '**CONSIDERANDO** a aprovação da Assembleia Nacional;', '', '**CONSIDERANDO** a vaga aberta;', '', '**DECRETA:**', '',
    '**Art. 1º** Fica nomeado Fulano.\nParágrafo único. A posse será em 30 dias.', '', '**Art. 2º** Este Decreto entra em vigor na data de sua publicação.', '',
    '*Brasília, 5 de março de 2002.*', '', '🖊️ *Assinado*', '**JOSÉ SARNEY DE ARAÚJO COSTA**', 'Presidente da República', '', '🖊️ *Assinado*', '**LUIZ INÁCIO LULA DA SILVA**', 'Presidente do Conselho de Ministros'].join('\n'));
  const pcm = mensagemAto({ tipo: 'decreto', numero: 18, data: { dia: 2, mes: 8, ano: 2005 }, ementa: 'Regulamenta a Lei nº 005.', fundamento: 'no uso de suas atribuições, decreta:', artigos: [{ texto: 'X.', extras: [] }], assinante: { nome: 'Lula', cargo: 'Presidente do Conselho de Ministros' } });
  assert.match(pcm, /<:premie:\d+> \*\*\| PRESIDÊNCIA DO CONSELHO DE MINISTROS\*\*\n<:constituicao:\d+> \*\*\| DECRETO Nº 018\/2005\*\*/);
  assert.match(pcm, /\*\*O GOVERNO FEDERAL\*\*, por seu Presidente do Conselho de Ministros, no uso de suas atribuições,\n\n\*\*DECRETA:\*\*/);
  const min = mensagemAto({ tipo: 'portaria', numero: 19, data: { dia: 3, mes: 8, ano: 2005 }, ementa: 'Determina obras.', fundamento: '', artigos: [{ texto: 'X.', extras: [] }], assinante: { nome: 'Lobão Filho', cargo: 'Ministro dos Recursos Naturais' } });
  assert.match(min, /🏛️ \*\*\| MINISTÉRIO DOS RECURSOS NATURAIS\*\*\n📄 \*\*\| PORTARIA Nº 019\/2005\*\*/);
  assert.match(min, /\*\*O MINISTRO DE ESTADO DOS RECURSOS NATURAIS\*\*, no exercício das atribuições de direção ministerial previstas no art\. 102, § 1º, da Constituição da República Federal do Brasil,\n\n\*\*RESOLVE:\*\*/);
  // divisão: nenhuma parte passa do limite e nada se perde
  const longo = Array.from({ length: 40 }, (_, k) => `**Art. ${k + 1}º** ` + 'Texto do artigo com bastante conteúdo para encher. '.repeat(6)).join('\n\n');
  for (const lim of [2000, 4000]) { const ps = divide(longo, lim); assert.ok(ps.every(x => x.length <= lim)); assert.equal(ps.join('\n\n').replace(/\s+/g, ' '), longo.replace(/\s+/g, ' ')); }
  assert.ok(divide(longo, 2000).length > divide(longo, 4000).length);
  assert.ok(divide('x'.repeat(5000), 2000).every(x => x.length <= 2000));
});

test('formato mensagem: privado manda as partes para copiar; público posta no canal em mensagens de até 2.000', async () => {
  const corpo = Array.from({ length: 12 }, (_, k) => `Art. ${k + 1}º ` + 'Fica estabelecida a regra de número tal, com detalhes suficientes para alongar. '.repeat(5)).join('\n');
  const form = (pub, fmt, nitro) => ({ ...base, type: 5, data: { custom_id: `ato:form:decreto:0:${pub}:${fmt}:${nitro}`, components: comp({ ementa: 'Dispõe sobre regras.', fundamento: '', corpo, assinam: 'Referenda: Lula - Presidente do Conselho de Ministros', considerandos: 'Considerando que a Assembleia aprovou;\na necessidade de regras' }) } });
  // privado, sem Nitro
  let d = discord(); await roda(form(0, 'm', 0), d, { ...env, AI: undefined });
  assert.match(d.st.editado.content, /Formato: \*\*mensagem de texto\*\* \(\d+ parte\(s\) de até 2\.000 caracteres, sem Nitro\)/);
  const rasc = JSON.parse(d.st.editado.arq['rascunho.json']); assert.deepEqual(rasc.ato.considerandos, ['a Assembleia aprovou', 'a necessidade de regras']);
  d.st.arquivos['rascunho.json'] = d.st.editado.arq['rascunho.json'];
  await roda({ ...base, type: 3, data: { custom_id: 'ato:pub' }, message: { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }] } }, d);
  assert.ok(!d.st.enviado && !d.st.postados, 'privado não posta');
  assert.match(d.st.editado.content, /pronto \(só você vê\)\. Abaixo, em (\d+) parte/);
  const n = +d.st.editado.content.match(/em (\d+) parte/)[1];
  assert.ok(n >= 3); assert.equal(d.st.seguintes.length, n);
  for (const sg of d.st.seguintes) { assert.equal(sg.flags, 64); const t = sg.embeds[0].description; assert.ok(t.startsWith('```\n') && t.length - 8 <= 2000); }
  assert.match(d.st.seguintes[0].embeds[0].description, /\*\*\| DECRETO Nº 026\/2006\*\*[\s\S]*\*\*CONSIDERANDO\*\* a Assembleia aprovou;/);
  assert.match(d.st.seguintes.at(-1).embeds[0].description, /LUIZ INÁCIO LULA DA SILVA|LULA\*\*\nPresidente do Conselho de Ministros/);
  // privado, com Nitro: menos partes
  let d2 = discord(); await roda(form(0, 'm', 1), d2, { ...env, AI: undefined }); d2.st.arquivos['rascunho.json'] = d2.st.editado.arq['rascunho.json'];
  await roda({ ...base, type: 3, data: { custom_id: 'ato:pub' }, message: { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }] } }, d2);
  assert.ok(d2.st.seguintes.length < n); assert.ok(d2.st.seguintes.every(sg => sg.embeds[0].description.length <= 4096));
  // público, PDF e mensagem: posta no canal (PDF na primeira) em partes de até 2.000
  let d3 = discord(); await roda(form(1, 'a', 1), d3, { ...env, AI: undefined }); d3.st.arquivos['rascunho.json'] = d3.st.editado.arq['rascunho.json'];
  await roda({ ...base, type: 3, data: { custom_id: 'ato:pub' }, message: { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }] } }, d3);
  assert.deepEqual(Object.keys(d3.st.enviado.arq), ['decreto_n2620122006.pdf']); assert.ok(d3.st.enviado.content.length <= 2000);
  assert.ok(d3.st.postados.every(x => x.content.length <= 2000));
  assert.match(d3.st.editado.content, /publicado em <#CATOS> em \d+ mensagem\(ns\), com o PDF/);
});

test('PDF com considerandos: preâmbulo termina em vírgula e o verbo vem depois', async () => {
  const a = montaAto({ tipo: 'decreto', numero: 2, data: D, ementa: 'X.', fundamento: 'no uso de suas atribuições, decreta:', considerandos: ['a necessidade'], artigos: [{ texto: 'Fica X.', extras: [] }], assinante: { nome: 'LULA', cargo: 'Presidente do Conselho de Ministros' } });
  assert.deepEqual(a.preambulo, { neg: 'O GOVERNO FEDERAL', resto: ', por seu Presidente do Conselho de Ministros, no uso de suas atribuições,' });
  assert.equal(a.verbo, 'decreta'); assert.deepEqual(a.considerandos, ['a necessidade']);
  const doc = await PDFDocument.load(await geraPdf(a)); assert.ok(doc.getPageCount() >= 2);
  const sem = montaAto({ ...a, fundamento: 'no uso de suas atribuições, decreta:', artigos: [{ texto: 'Fica X.', extras: [] }], considerandos: [], assinante: { nome: 'JOSÉ SARNEY DE ARAÚJO COSTA', cargo: 'Presidente da República', padrao: true } });
  assert.equal(sem.preambulo.resto, ', no uso de suas atribuições, decreta:');
});

test('/ato "Mais texto": continua o texto em outro bloco e o ato passa a ter os artigos novos', async () => {
  const d = discord(); await roda(formEnviado({ ementa: 'Dispõe sobre X.', fundamento: '', corpo: 'Art. 1º Primeiro.', assinam: '' }), d);
  const msg = () => { d.st.arquivos = d.st.arquivos || {}; d.st.arquivos['rascunho.json'] = d.st.editado.arq['rascunho.json']; return { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }] }; };
  const m = await roda({ ...base, type: 3, data: { custom_id: 'ato:mais' }, message: msg() }, d); assert.equal(m.type, 9);
  await roda({ ...base, type: 5, data: { custom_id: 'ato:maisform', components: [{ type: 1, components: [{ type: 4, custom_id: 'novo', value: 'Art. 2º Segundo.\nI - item;' }] }] }, message: msg() }, d);
  const r = JSON.parse(d.st.editado.arq['rascunho.json']); assert.deepEqual(r.ato.artigos.map(a => a.texto).slice(0, 2), ['Primeiro.', 'Segundo.']); assert.equal(r.ato.artigos[1].extras[0], 'I - item;');
  assert.match(d.st.editado.content, /2 blocos/);
});

test('/ato depois de Finalizar: "Reabrir prévia" traz a prévia de volta com o mesmo texto', async () => {
  const d = discord(); await roda(formEnviado({ ementa: 'Dispõe sobre X.', fundamento: '', corpo: 'Art. 1º Primeiro.', assinam: '' }), d);
  d.st.arquivos['rascunho.json'] = d.st.editado.arq['rascunho.json'];
  const msg = { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }] };
  await roda({ ...base, type: 3, data: { custom_id: 'ato:pub' }, message: msg }, d);
  assert.equal(d.st.reabrir.components[0].components[0].custom_id, 'ato:reabre'); assert.ok(d.st.reabrir.arq['rascunho.json']);
  const r = await roda({ ...base, type: 3, data: { custom_id: 'ato:reabre' }, message: msg }, d);
  assert.equal(r.type, 6); assert.match(d.st.editado.content, /Prévia/); assert.equal(d.st.editado.components[0].components[2].custom_id, 'ato:mais');
});
