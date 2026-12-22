import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { trataInteracao } from '../src/interacoes.js';
import { COMANDOS } from '../src/comandos.js';
import { numeroEDataManual, numeroEDataTxt, tituloAto, fechoAto, nomeArquivo, artigosDe, fundamento, comVigencia, referendas, proximoNumero, prefixoArt, independencia, republica } from '../src/atos/modelo.js';
import { confereIA, organizaComIA } from '../src/atos/ia.js';
import { montaRascunho, podeAto } from '../src/atos/fluxo.js';
import { geraPdf, montaAto } from '../src/atos/pdf.js';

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
  assert.equal(fundamento(''), 'no uso de suas atribuições constitucionais, decreta:');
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
test('rascunho: com IA usa a organização dela; se falhar, formata o texto do jogador e avisa', async () => {
  let r = await montaRascunho({ AI: iaFalsa({ response: JSON.stringify(boa) }) }, entrada, true);
  assert.equal(r.usouIA, true); assert.equal(r.ato.ementa, 'Nomeia Fulano para o cargo X.'); assert.ok(r.avisos.some(a => /ementa foi sugerida/.test(a)));
  r = await montaRascunho({ AI: iaFalsa({ response: 'lixo' }) }, { ...entrada, ementa: 'Nomeia Fulano' }, true);
  assert.equal(r.usouIA, false); assert.equal(r.ato.ementa, 'Nomeia Fulano.'); assert.ok(r.avisos.some(a => /sem a IA/.test(a))); assert.equal(r.ato.artigos.length, 2);   // 1 do jogador + vigência
  await assert.rejects(montaRascunho({}, entrada, false), /ementa/i);
});

// ---- PDF ----
const ato = montaAto({ numero: 25, data: D, ementa: 'Nomeia José Celso de Mello Filho para o cargo de Ministro do Supremo Tribunal Federal, na vaga do Ministro Sydney Sanches.', fundamento: 'no uso da atribuição que lhe confere o art. 93, resolve:', artigos: [{ texto: 'Fica nomeado JOSÉ CELSO DE MELLO FILHO.', extras: [] }, { texto: 'Este Decreto entra em vigor na data de sua publicação.', extras: [] }], assinante: 'JOSÉ SARNEY DE ARAÚJO COSTA' });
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
const env = { DISCORD_BOT_TOKEN: 'x', DISCORD_PUBLIC_KEY: hex(new Uint8Array(await webcrypto.subtle.exportKey('raw', par.publicKey))), DISCORD_APP_ID: 'BOT', CARGO_PRESIDENTE_ID: 'PRES', ATOS_CANAL_ID: 'CATOS', ATOS_ULTIMO_NUMERO: '25', AI: iaFalsa({ response: JSON.stringify(boa) }), PAUSED: 'true', FROZEN_AT: '2026-12-09T21:00:00-03:00' };
const assinado = async obj => { const corpo = JSON.stringify(obj), carimbo = '1700000000', sig = new Uint8Array(await webcrypto.subtle.sign({ name: 'Ed25519' }, par.privateKey, ENC.encode(carimbo + corpo))); return new Request('https://x/interacoes', { method: 'POST', body: corpo, headers: { 'x-signature-ed25519': hex(sig), 'x-signature-timestamp': carimbo } }); };
function discord({ canalMsgs = [], envio = 200 } = {}) {
  const st = { chamadas: [], editado: null, enviado: null, arquivos: {} };
  const f = async (url, op = {}) => {
    const u = new URL(url), p = u.pathname.replace('/api/v10', ''), m = op.method || 'GET'; st.chamadas.push([m, p]);
    if (op.body instanceof FormData) { const pj = JSON.parse(op.body.get('payload_json')); const arq = {}; for (const [k, v] of op.body.entries()) if (k.startsWith('files[')) arq[v.name] = Buffer.from(await v.arrayBuffer()); if (m === 'PATCH') st.editado = { ...pj, arq }; else { st.enviado = { ...pj, arq, p }; if (envio !== 200) return new Response('{"message":"Missing Access"}', { status: envio }); } return new Response('{}'); }
    if (m === 'PATCH') { st.editado = JSON.parse(op.body); return new Response('{}'); }
    if (/\/channels\/CATOS\/messages$/.test(p) && m === 'GET') return new Response(JSON.stringify(canalMsgs));
    if (u.host === 'cdn.test') return new Response(st.arquivos[u.pathname.slice(1)] || '', { status: st.arquivos[u.pathname.slice(1)] ? 200 : 404 });
    return new Response('{}', { status: 404 });
  };
  return { st, f };
}
const roda = async (obj, d, e = env) => { const pend = []; const r = await trataInteracao(await assinado(obj), e, { waitUntil: p => pend.push(p) }, d.f); const corpo = await r.json(); await Promise.all(pend); return corpo; };
const base = { application_id: 'BOT', token: 'T', guild_id: 'G', channel_id: 'C1', member: { roles: ['PRES'], nick: 'Pres', user: { id: 'M1', username: 'p' } } };
const comp = o => Object.entries(o).map(([k, v]) => ({ type: 1, components: [{ type: 4, custom_id: k, value: v }] }));
const formEnviado = (campos, extra = {}) => ({ ...base, type: 5, data: { custom_id: 'ato:form:1', components: comp(campos) }, ...extra });

test('o comando /decreto está registrado', () => { const c = COMANDOS.find(x => x.name === 'decreto'); assert.equal(c.type, 1); assert.equal(c.options[0].name, 'ia'); });
test('permissão: Presidente e administração podem; os outros não', () => {
  assert.equal(podeAto({ roles: ['PRES'] }, env), true); assert.equal(podeAto({ roles: ['1357867220675334227'] }, env), true); assert.equal(podeAto({ roles: ['QUALQUER'] }, env), false); assert.equal(podeAto({ roles: ['PRES'] }, {}), false);
});
test('formulário respeita os limites do Discord (rótulo 45, placeholder 100, título 45)', async () => {
  const d = discord(), r = await roda({ ...base, type: 2, data: { type: 1, name: 'decreto' } }, d); assert.ok(r.data.title.length <= 45);
  for (const l of r.data.components) { const c = l.components[0]; assert.ok(c.label.length <= 45, c.label); assert.ok(!c.placeholder || c.placeholder.length <= 100, c.placeholder); }
});
test('/decreto abre o formulário; quem não pode recebe recusa só para ele', async () => {
  const d = discord(); let r = await roda({ ...base, type: 2, data: { type: 1, name: 'decreto', options: [] } }, d);
  assert.equal(r.type, 9); assert.equal(r.data.custom_id, 'ato:form:1'); assert.equal(r.data.components.length, 5);
  r = await roda({ ...base, member: { roles: ['X'] }, type: 2, data: { type: 1, name: 'decreto' } }, d); assert.equal(r.type, 4); assert.equal(r.data.flags, 64); assert.match(r.data.content, /não tem permissão/);
  r = await roda({ ...base, type: 2, data: { type: 1, name: 'decreto', options: [{ name: 'ia', type: 5, value: false }] } }, d); assert.equal(r.data.custom_id, 'ato:form:0');
});
test('formulário enviado → prévia em PDF (número 26, data congelada 20/12/2006) com os 3 botões', async () => {
  const d = discord(); const r = await roda(formEnviado({ ementa: '', fundamento: '', corpo: entrada.corpo, referenda: '' }), d);
  assert.equal(r.type, 5); assert.equal(r.data.flags, 64);
  const e = d.st.editado; assert.match(e.content, /DECRETO N° 26, DE 20 DE DEZEMBRO DE 2006\./); assert.match(e.content, /<#CATOS>/); assert.deepEqual(e.components[0].components.map(c => c.custom_id), ['ato:pub', 'ato:edit', 'ato:nd', 'ato:can']);
  assert.deepEqual(Object.keys(e.arq), ['previa_decreto_n2620122006.pdf', 'rascunho.json']);
  const rasc = JSON.parse(e.arq['rascunho.json']); assert.equal(rasc.usouIA, true); assert.equal(rasc.ato.artigos.length, 3);
  assert.equal((await PDFDocument.load(e.arq['previa_decreto_n2620122006.pdf'])).getPageCount(), 2);
});
test('número vem do canal quando há atos mais novos que a configuração', async () => {
  const d = discord({ canalMsgs: [{ attachments: [{ filename: 'decreto_n3010122006.pdf' }] }] }); await roda(formEnviado({ ementa: 'Nomeia Fulano', fundamento: '', corpo: 'Art. 1º Fica nomeado Fulano.', referenda: '' }), d, { ...env, AI: undefined });
  assert.match(d.st.editado.content, /DECRETO N° 31,/); 
});
test('sem ementa e sem IA: erro claro, nada de prévia', async () => {
  const d = discord(); await roda(formEnviado({ ementa: '', fundamento: '', corpo: 'Fica instituído X.', referenda: '' }), d, { ...env, AI: undefined });
  assert.match(d.st.editado.content, /❌.*ementa/i); assert.deepEqual(d.st.editado.components, []);
});
test('Publicar: lê o rascunho da prévia, posta o PDF no canal e confirma só para o autor', async () => {
  const d = discord(); await roda(formEnviado({ ementa: 'Nomeia Fulano', fundamento: '', corpo: 'Art. 1º Fica nomeado Fulano.', referenda: 'Lula - Chefe de Governo' }), d, { ...env, AI: undefined });
  d.st.arquivos['rascunho.json'] = d.st.editado.arq['rascunho.json'];
  const msg = { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }] };
  const r = await roda({ ...base, type: 3, data: { custom_id: 'ato:pub' }, message: msg }, d);
  assert.equal(r.type, 7); assert.match(r.data.content, /Publicando/);
  assert.equal(d.st.enviado.p, '/channels/CATOS/messages'); assert.match(d.st.enviado.content, /^\*\*DECRETO N° 26, DE 20 DE DEZEMBRO DE 2006\.\*\*\n\*Nomeia Fulano\.\*$/); assert.deepEqual(d.st.enviado.allowed_mentions, { parse: [] });
  assert.deepEqual(Object.keys(d.st.enviado.arq), ['decreto_n2620122006.pdf']); assert.match(d.st.editado.content, /✅.*publicado em <#CATOS>/);
});
test('Publicar sem permissão no canal: mensagem explica o que falta', async () => {
  const d = discord({ envio: 403 }); await roda(formEnviado({ ementa: 'Nomeia Fulano', fundamento: '', corpo: 'Fica nomeado Fulano.', referenda: '' }), d, { ...env, AI: undefined });
  d.st.arquivos['rascunho.json'] = d.st.editado.arq['rascunho.json'];
  await roda({ ...base, type: 3, data: { custom_id: 'ato:pub' }, message: { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }] } }, d);
  assert.match(d.st.editado.content, /❌.*Anexar arquivos/);
});
test('Editar reabre o formulário com o que foi digitado; Cancelar não publica nada', async () => {
  const d = discord(); await roda(formEnviado({ ementa: 'Nomeia Fulano', fundamento: 'no uso de X', corpo: 'Fica nomeado Fulano.', referenda: '' }), d, { ...env, AI: undefined });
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
  await roda(formEnviado({ ementa: 'Nomeia Fulano', fundamento: '', corpo: 'Fica nomeado Fulano.', referenda: '', numdata: '27, 05/03/2006' }), d, { ...env, AI: undefined });
  assert.match(d.st.editado.content, /DECRETO N° 27, DE 5 DE MARÇO DE 2006\./); assert.match(d.st.editado.content, /definidos por você/); assert.match(d.st.editado.content, /Já existe um ato nº 27/);
  assert.ok(Object.keys(d.st.editado.arq).includes('previa_decreto_n2705032006.pdf'));
  d.st.arquivos['rascunho.json'] = d.st.editado.arq['rascunho.json'];
  await roda({ ...base, type: 3, data: { custom_id: 'ato:pub' }, message: { attachments: [{ filename: 'rascunho.json', url: 'https://cdn.test/rascunho.json' }] } }, d, { ...env, AI: undefined });
  assert.deepEqual(Object.keys(d.st.enviado.arq), ['decreto_n2705032006.pdf']); assert.match(d.st.enviado.content, /^\*\*DECRETO N° 27, DE 5 DE MARÇO DE 2006\./);
});
test('campo Nº e data inválido: recusa na hora, sem apagar nada', async () => {
  const d = discord(); const r = await roda(formEnviado({ ementa: 'X', fundamento: '', corpo: 'Fica X.', referenda: '', numdata: '31/02/2006' }), d);
  assert.equal(r.type, 4); assert.match(r.data.content, /não existe/); assert.equal(d.st.editado, null);
});
test('botão "Nº e data": abre a janelinha e atualiza a prévia; vazio volta ao automático', async () => {
  const d = discord(); await roda(formEnviado({ ementa: 'Nomeia Fulano', fundamento: '', corpo: 'Fica nomeado Fulano.', referenda: '' }), d, { ...env, AI: undefined });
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
  const d = discord(); await roda(formEnviado({ ementa: 'X', fundamento: '', corpo: 'Fica X.', referenda: '', numdata: '03/02/2004' }), d, { ...env, AI: undefined, PAUSED: undefined, FROZEN_AT: undefined });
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
