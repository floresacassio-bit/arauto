// /decreto: formulário → (IA opcional) → prévia em PDF só para o autor → Publicar / Editar / Cancelar.
// Sem banco de dados: o rascunho viaja dentro da própria mensagem de prévia (arquivo rascunho.json) e o próximo número
// é lido do que já foi publicado no canal.
import { dataRP } from '../tempo.js';
import { lerPausa } from '../pausa.js';
import { CARGOS_ADMIN, ATOS } from '../config.js';
import { geraPdf, montaAto } from './pdf.js';
import { organizaComIA } from './ia.js';
import { limpa, fundamento as fundamentoDe, artigosDe, comVigencia, referendas as referendasDe, proximoNumero, tituloAto, nomeArquivo, numeroEDataManual, numeroEDataTxt, numerosDe } from './modelo.js';

const json = o => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
const so_voce = content => json({ type: 4, data: { content, flags: 64 } });
const API = 'https://discord.com/api/v10';
const BOTOES = [{ type: 1, components: [{ type: 2, style: 3, label: 'Publicar', custom_id: 'ato:pub' }, { type: 2, style: 2, label: 'Editar', custom_id: 'ato:edit' }, { type: 2, style: 1, label: 'Nº e data', custom_id: 'ato:nd' }, { type: 2, style: 4, label: 'Cancelar', custom_id: 'ato:can' }] }];

// Quem pode emitir decreto: o cargo de Presidente (CARGO_PRESIDENTE_ID) ou a administração
export const podeAto = (membro, env) => !!membro && (membro.roles || []).some(r => r in CARGOS_ADMIN || (env && env.CARGO_PRESIDENTE_ID && r === String(env.CARGO_PRESIDENTE_ID)));

export const ehInteracaoDeAto = i => (i.type === 2 && i.data && i.data.type === 1 && i.data.name === 'decreto') || ((i.type === 3 || i.type === 5) && String((i.data && i.data.custom_id) || '').startsWith('ato:'));

const campo = (id, label, estilo, { max, valor, req, ph } = {}) => ({ type: 1, components: [{ type: 4, custom_id: id, label, style: estilo, max_length: max, required: !!req, value: valor ? String(valor).slice(0, max) : undefined, placeholder: ph }] });
export const formulario = (ia, v = {}) => ({ type: 9, data: { custom_id: 'ato:form:' + (ia ? 1 : 0), title: 'Novo decreto', components: [
  campo('ementa', 'Ementa (vazio = a IA sugere)', 1, { max: 400, valor: v.ementa, ph: 'Ex.: Nomeia Fulano para o cargo de...' }),
  campo('fundamento', 'Fundamento legal (opcional)', 2, { max: 800, valor: v.fundamento, ph: 'Continua "O PRESIDENTE DA REPÚBLICA,": no uso da atribuição que lhe confere o art. 84, decreta:' }),
  campo('corpo', 'Texto do decreto (artigos)', 2, { max: 4000, valor: v.corpo, req: true, ph: 'Pode escrever solto ou já em Art. 1º, Art. 2º...' }),
  campo('referenda', 'Referenda: Nome - Cargo (opcional)', 2, { max: 400, valor: v.referenda, ph: 'Uma pessoa por linha. Vazio = sem referenda' }),
  campo('numdata', 'Nº e data (opcional)', 1, { max: 60, valor: v.numdata, ph: 'Ex.: 26, 20/12/2006 (ou só o número, ou só a data). Vazio = automático' }),
] } });

const valorDe = (i, id) => { for (const l of (i.data.components || [])) for (const c of (l.components || [])) if (c.custom_id === id) return String(c.value || ''); return ''; };

// Entrada do jogador → rascunho pronto (ementa, fundamento, artigos). `ia` liga o Gemma; sem ele (ou se falhar) vale o texto como veio.
export async function montaRascunho(env, entrada, ia) {
  const avisos = []; let base = null, usouIA = false;
  const e = { ementa: limpa(entrada.ementa), fundamento: limpa(entrada.fundamento), corpo: limpa(entrada.corpo), referenda: limpa(entrada.referenda), numdata: limpa(entrada.numdata) };
  const manual = numeroEDataManual(e.numdata); if (manual.erro) throw new Error(manual.erro);
  if (ia) {
    const r = await organizaComIA(env.AI, e);
    if (r.ok) { base = r.dados; usouIA = true; } else avisos.push('Formatei sem a IA: ' + r.motivo + '.');
  }
  if (!base) base = { ementa: e.ementa, fundamento: e.fundamento, artigos: artigosDe(e.corpo) };
  if (!base.artigos.length) throw new Error('O texto do decreto está vazio.');
  const ementa = (e.ementa || base.ementa || '').replace(/\s+/g, ' ').trim();
  if (!ementa) throw new Error('Faltou a ementa (e a IA não sugeriu uma). Escreva a ementa, por exemplo: "Dispõe sobre...".');
  if (usouIA && !e.ementa) avisos.push('A ementa foi sugerida pela IA: confira.');
  const v = comVigencia(base.artigos);
  if (v.acrescentou) avisos.push('Acrescentei o artigo de vigência ("entra em vigor na data de sua publicação"), que todo decreto do modelo tem.');
  return { v: 1, tipo: 'decreto', ia: !!ia, usouIA, entrada: e, ato: { ementa: /[.!?]$/.test(ementa) ? ementa : ementa + '.', fundamento: fundamentoDe(base.fundamento || e.fundamento), artigos: v.artigos }, referendas: referendasDe(e.referenda), manual, avisos };
}

// Número e data do momento: os digitados à mão (manual) valem; o que faltar vem do canal (próximo número) e do relógio do RP
async function numeroEData(env, api, canalId, manual = {}) {
  let data = manual.data;
  if (!data) { try { data = dataRP(Date.now(), lerPausa(env)); } catch (e) { throw new Error('A pausa do relógio está mal configurada: ' + e.message); } }
  if (!data) throw new Error('O relógio do RP está parado em uma pausa, sem data de RP. Digite a data à mão no botão "Nº e data" ou tente quando o RP estiver rodando.');
  let msgs = []; const r = canalId ? await api('GET', `/channels/${canalId}/messages?limit=100`) : null;
  if (r && r.ok && Array.isArray(r.json)) msgs = r.json;
  const repetido = manual.numero && numerosDe(msgs).has(manual.numero);
  return { numero: manual.numero || proximoNumero(msgs, env.ATOS_ULTIMO_NUMERO), data, leu: !!(r && r.ok), repetido: !!repetido };
}

const montaDoRascunho = (env, rasc, numero, data) => montaAto({ tipo: rasc.tipo, numero, data, ementa: rasc.ato.ementa, fundamento: rasc.ato.fundamento, artigos: rasc.ato.artigos, referendas: rasc.referendas, assinante: env.PRESIDENTE_NOME || ATOS.PRESIDENTE_NOME });

// Envia/edita mensagem com arquivos (multipart). `corpo` = campos da mensagem; `arquivos` = [{ nome, bytes, tipo }]
async function comArquivos(f, metodo, url, corpo, arquivos, cab = {}) {
  const fd = new FormData();
  fd.append('payload_json', JSON.stringify({ ...corpo, attachments: arquivos.map((a, k) => ({ id: k, filename: a.nome })) }));
  arquivos.forEach((a, k) => fd.append(`files[${k}]`, new Blob([a.bytes], { type: a.tipo }), a.nome));
  const r = await f(url, { method: metodo, headers: { 'User-Agent': 'ArautoALRP (alrp, 1.0)', ...cab }, body: fd });
  return { ok: r.ok, status: r.status, texto: r.ok ? '' : (await r.text()).slice(0, 300) };
}
const enc = new TextEncoder();
const interno = (i) => `https://discord.com/api/v10/webhooks/${i.application_id}/${i.token}/messages/@original`;

async function mostraPrevia(f, env, api, i, rasc) {
  const { numero, data, repetido } = await numeroEData(env, api, env.ATOS_CANAL_ID || i.channel_id, rasc.manual || {});
  const ato = montaDoRascunho(env, rasc, numero, data);
  const pdf = await geraPdf(ato), titulo = tituloAto(rasc.tipo, numero, data);
  const canal = env.ATOS_CANAL_ID || i.channel_id;
  const texto = [`📄 **Prévia — ${titulo}**`, `*${rasc.ato.ementa}*`, '', `Confira o PDF abaixo. Ao **Publicar**, ele sai em <#${canal}> como ato da Presidência.`, (rasc.manual && (rasc.manual.numero || rasc.manual.data)) ? `Número e data: **definidos por você** (${numeroEDataTxt(rasc.manual)}); o que faltou é automático. Use **Nº e data** para mudar.` : 'Número e data: **automáticos** (próximo número do canal e data do relógio do RP, conferidos na hora de publicar). Use **Nº e data** para escolher à mão.', ...(repetido ? [`⚠️ Já existe um ato nº ${numero} publicado em <#${canal}>.`] : []), ...rasc.avisos.map(a => '⚠️ ' + a)].join('\n').slice(0, 1900);
  const r = await comArquivos(f, 'PATCH', interno(i), { content: texto, components: BOTOES }, [{ nome: 'previa_' + nomeArquivo(rasc.tipo, numero, data), bytes: pdf, tipo: 'application/pdf' }, { nome: 'rascunho.json', bytes: enc.encode(JSON.stringify(rasc)), tipo: 'application/json' }]);
  if (!r.ok) throw new Error('O Discord recusou a prévia: ' + r.status + ' ' + r.texto);
}

const erroEfemero = (f, i, msg) => f(interno(i), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: '❌ ' + String(msg).slice(0, 1800), components: [], attachments: [] }) });

async function lerRascunho(f, i) {
  const a = ((i.message && i.message.attachments) || []).find(x => x.filename === 'rascunho.json');
  if (!a) throw new Error('Não achei o rascunho nesta mensagem. Use /decreto de novo.');
  const r = await f(a.url); if (!r.ok) throw new Error('Não consegui ler o rascunho (' + r.status + '). Use /decreto de novo.');
  return r.json();
}

async function publica(f, env, api, i) {
  const rasc = await lerRascunho(f, i), canal = env.ATOS_CANAL_ID || i.channel_id;
  const { numero, data } = await numeroEData(env, api, canal, rasc.manual || {});
  const ato = montaDoRascunho(env, rasc, numero, data), pdf = await geraPdf(ato), titulo = tituloAto(rasc.tipo, numero, data);
  const msg = { content: `**${titulo}**\n*${rasc.ato.ementa}*`, allowed_mentions: { parse: [] } };
  const r = await comArquivos(f, 'POST', `${API}/channels/${canal}/messages`, msg, [{ nome: nomeArquivo(rasc.tipo, numero, data), bytes: pdf, tipo: 'application/pdf' }], { Authorization: 'Bot ' + env.DISCORD_BOT_TOKEN });
  if (!r.ok) throw new Error(r.status === 403 || r.status === 404 ? `O bot não consegue enviar em <#${canal}> (${r.status}). Dê a ele "Ver canal", "Enviar mensagens" e "Anexar arquivos" nesse canal.` : 'O Discord recusou a publicação: ' + r.status + ' ' + r.texto);
  await f(interno(i), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: `✅ **${titulo}** publicado em <#${canal}>.`, components: [], attachments: [] }) });
}

// Ponto de entrada: devolve a Response da interação. As partes demoradas rodam em ctx.waitUntil.
export async function trataAto(i, env, ctx, f, api) {
  if (!podeAto(i.member, env)) return so_voce('Você não tem permissão para emitir decretos. Isso é do Presidente da República (ou da administração).');
  if (i.type === 2) {   // /decreto [ia]
    const op = (i.data.options || []).find(o => o.name === 'ia');
    return json(formulario(op ? !!op.value : true));
  }
  const cid = String(i.data.custom_id), segue = fn => { ctx.waitUntil(fn().catch(async e => { console.error('arauto', e && e.message); await erroEfemero(f, i, (e && e.message) || 'Erro inesperado. Tente de novo.'); })); };
  if (i.type === 5 && cid.startsWith('ato:form:')) {   // formulário enviado (novo ou editado)
    const ia = cid.endsWith(':1'), entrada = { ementa: valorDe(i, 'ementa'), fundamento: valorDe(i, 'fundamento'), corpo: valorDe(i, 'corpo'), referenda: valorDe(i, 'referenda'), numdata: valorDe(i, 'numdata') };
    if (!limpa(entrada.corpo)) return so_voce('O texto do decreto não pode ficar vazio.');
    const nd = numeroEDataManual(entrada.numdata); if (nd.erro) return so_voce('❌ ' + nd.erro + ' (campo "Nº e data"). Use Editar para corrigir; nada foi publicado.');
    segue(async () => { const rasc = await montaRascunho(env, entrada, ia); await mostraPrevia(f, env, api, i, rasc); });
    return json({ type: i.message ? 6 : 5, data: i.message ? undefined : { flags: 64 } });
  }
  if (i.type === 3 && cid === 'ato:can') return json({ type: 7, data: { content: 'Cancelado. Nada foi publicado.', components: [], attachments: [] } });
  if (i.type === 3 && cid === 'ato:pub') { segue(() => publica(f, env, api, i)); return json({ type: 7, data: { content: '⏳ Publicando...', components: [], attachments: [] } }); }
  if (i.type === 3 && cid === 'ato:nd') {   // botão "Nº e data": janelinha só com esses dois campos
    try {
      const rasc = await lerRascunho(f, i), m = rasc.manual || {};
      return json({ type: 9, data: { custom_id: 'ato:ndform', title: 'Número e data do decreto', components: [
        campo('numero', 'Número (vazio = automático)', 1, { max: 4, valor: m.numero, ph: 'Ex.: 26' }),
        campo('data', 'Data dd/mm/aaaa (vazio = relógio do RP)', 1, { max: 10, valor: m.data ? numeroEDataTxt({ data: m.data }) : '', ph: 'Ex.: 20/12/2006' }),
      ] } });
    } catch (e) { return so_voce('❌ ' + e.message); }
  }
  if (i.type === 5 && cid === 'ato:ndform') {
    const num = limpa(valorDe(i, 'numero')), dat = limpa(valorDe(i, 'data')), m = numeroEDataManual([num, dat].filter(Boolean).join(', '));
    if (m.erro) return so_voce('❌ ' + m.erro);
    if (num && !/^\d{1,4}$/.test(num)) return so_voce('❌ O número deve conter só dígitos (ex.: 26).');
    segue(async () => { const rasc = await lerRascunho(f, i); rasc.manual = m; rasc.entrada.numdata = numeroEDataTxt(m); await mostraPrevia(f, env, api, i, rasc); });
    return json({ type: 6 });
  }
  if (i.type === 3 && cid === 'ato:edit') {
    try { const rasc = await lerRascunho(f, i); return json(formulario(rasc.ia, rasc.entrada)); } catch (e) { return so_voce('❌ ' + e.message); }
  }
  return so_voce('Comando não reconhecido.');
}
