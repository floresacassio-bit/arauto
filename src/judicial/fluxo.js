// /atojudicial: atos administrativos da Presidência do STF. Só o Presidente do STF (cargo em CARGOS_PRESIDENTE_STF_IDS) e a administração.
// Formulário → prévia só para o autor → Finalizar (padrão: só para ele copiar) ou Publicar (opção "publico").
// Formato: mensagem com o texto inteiro (padrão, modelo da Portaria GP nº 69/2019 com ementa) ou PDF com o timbre da Presidência,
// acompanhado da mensagem de divulgação (cabeçalho, título, ementa, "(EM ANEXO)", data e assinatura), como nos decretos.
// Sem banco: o rascunho viaja na própria prévia (rascunho.json), como no /ato e no /projeto.
import { dataRP } from '../tempo.js';
import { lerPausa } from '../pausa.js';
import { CARGOS_ADMIN } from '../config.js';
import { limpa, numeroEDataManual, numeroEDataTxt } from '../atos/modelo.js';
import { TIPOS_JUD, tipoJudValido, tituloJud, arquivoJud, corpoJud, fundamentoJud, considerandosDe, assinanteJud, mensagemJud, divulgacaoJud, numerosJud, divide, LIMITE, EMOJIS_JUD, VIGENCIA } from './modelo.js';
import { geraPdfJud } from './pdf.js';

const API = 'https://discord.com/api/v10', enc = new TextEncoder();
const json = o => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
const so_voce = content => json({ type: 4, data: { content, flags: 64 } });
const lista = v => String(v || '').split(/[,\s;]+/).filter(Boolean);
export const podeAtoJudicial = (membro, env) => !!membro && (membro.roles || []).some(r => r in CARGOS_ADMIN || lista(env && env.CARGOS_PRESIDENTE_STF_IDS).includes(String(r)));
export const ehInteracaoJudicial = i => (i.type === 2 && i.data && i.data.type === 1 && i.data.name === 'atojudicial') || ((i.type === 3 || i.type === 5) && String((i.data && i.data.custom_id) || '').startsWith('jud:'));

// Opções no custom_id: público, formato (m/p/a), Nitro
const idDe = o => `${o.publico ? 1 : 0}:${/^[pma]$/.test(o.formato) ? o.formato : 'm'}:${o.nitro ? 1 : 0}`;
const leOpcoes = r => ({ publico: r[0] === '1', formato: r[1] === 'm' ? 'm' : /^[pa]$/.test(r[1] || '') ? 'p' : 'm', nitro: r[2] === '1' });
const NOME_FORMATO = { p: 'PDF, com a mensagem de divulgação (sem o inteiro teor)', m: 'mensagem com o texto inteiro' };
const formatoDe = r => (r.formato === 'm' ? 'm' : 'p');   // "a" (mensagem e PDF) de versões antigas vale como PDF com divulgação

const campo = (id, label, estilo, { max, valor, req, ph } = {}) => ({ type: 1, components: [{ type: 4, custom_id: id, label, style: estilo, max_length: max, required: !!req, value: valor ? String(valor).slice(0, max) : undefined, placeholder: ph }] });
export function formularioJud(tipo, o, v = {}) {
  return { type: 9, data: { custom_id: `jud:form:${tipo}:${idDe(o)}`, title: `${TIPOS_JUD[tipo].nome} da Presidência do STF`.slice(0, 45), components: [
    campo('ementa', 'Ementa', 2, { max: 600, valor: v.ementa, req: true, ph: 'Ex.: Dispõe sobre a nomeação de Ministro do Supremo Tribunal Federal para...' }),
    campo('fundamento', 'Fundamento (vazio = Regimento Interno)', 2, { max: 600, valor: v.fundamento, ph: 'Continua "O PRESIDENTE DO STF,". Vazio: no uso de suas atribuições que lhe confere o RISTF' }),
    campo('considerandos', 'Considerandos (opcional, um por linha)', 2, { max: 2000, valor: v.considerandos, ph: 'Ex.: que velar pela intangibilidade das prerrogativas do STF... (sem "CONSIDERANDO")' }),
    // o campo só cabe 4.000 caracteres: o rótulo e a dica avisam que o resto entra depois, pelo botão "Mais texto" da prévia
    campo('corpo', 'Texto (após RESOLVE) — o resto vai na prévia', 2, { max: 4000, valor: v.corpo, req: true, ph: 'Livre (a 1ª linha segue "RESOLVE,") ou Art. 1º... Não coube? Use "Mais texto" na prévia.' }),
    campo('numdata', 'Nº e data (opcional)', 1, { max: 60, valor: v.numdata, ph: 'Ex.: 3, 24/09/2006 (ou só o número, ou só a data). Vazio = automático' }),
  ] } };
}
const valorDe = (i, id) => { for (const l of (i.data.components || [])) for (const c of (l.components || [])) if (c.custom_id === id) return String(c.value || ''); return ''; };

export function montaRascunhoJud(entrada, tipo, env) {
  const e = { ementa: limpa(entrada.ementa), fundamento: limpa(entrada.fundamento), considerandos: limpa(entrada.considerandos), corpo: limpa(entrada.corpo), numdata: limpa(entrada.numdata), extras: (entrada.extras || []).map(limpa).filter(Boolean) };
  if (!e.corpo) throw new Error('O texto do ato está vazio.');
  if (!e.ementa) throw new Error('Faltou a ementa.');
  const manual = numeroEDataManual(e.numdata); if (manual.erro) throw new Error(manual.erro);
  const corpo = corpoJud([e.corpo, ...e.extras].join('\n')), avisos = [];
  if (corpo.acrescentou) avisos.push(`Acrescentei o artigo de vigência ("${VIGENCIA}").`);
  return { v: 1, tipo, entrada: e, ementa: e.ementa.replace(/\s+/g, ' '), fundamento: fundamentoJud(e.fundamento), considerandos: considerandosDe(e.considerandos), corpo, assinante: assinanteJud(env), manual, avisos };
}

// Emoji do brasão pelo nome nos emojis do servidor (se o ID mudar, continua certo); procura uma vez e guarda
let cacheEmojis = null;
async function emojisDo(api, guild) {
  if (!cacheEmojis || Date.now() - cacheEmojis.t > 3600e3) {
    const r = guild ? await api('GET', `/guilds/${guild}/emojis`).catch(() => null) : null, mapa = {};
    if (r && r.ok && Array.isArray(r.json)) for (const e of r.json) mapa[String(e.name).toLowerCase()] = `<${e.animated ? 'a' : ''}:${e.name}:${e.id}>`;
    cacheEmojis = { t: Date.now(), mapa, ok: !!(r && r.ok) };
  }
  const m = cacheEmojis.mapa, o = {};
  for (const [k, { nome }] of Object.entries(EMOJIS_JUD)) if (m[nome.toLowerCase()]) o[k] = m[nome.toLowerCase()];
  return o;
}
export const limpaCacheEmojis = () => { cacheEmojis = null; };

async function numeroEData(env, api, canal, manual, tipo) {
  let data = manual.data;
  if (!data) { try { data = dataRP(Date.now(), lerPausa(env)); } catch (x) { throw new Error('A pausa do relógio está mal configurada: ' + x.message); } }
  if (!data) throw new Error('O relógio do RP está parado sem data. Digite a data à mão no botão "Nº e data".');
  const r = await api('GET', `/channels/${canal}/messages?limit=100`), msgs = r && r.ok && Array.isArray(r.json) ? r.json : [];
  const usados = numerosJud(msgs, tipo), minimo = Number(env['STF_ULTIMO_' + tipo.toUpperCase()]) || 0;
  return { numero: manual.numero || Math.max(minimo, ...usados) + 1, data, repetido: !!(manual.numero && usados.has(manual.numero)), achou: usados.size > 0 || minimo > 0 };
}
const doc = (r, numero, data) => ({ tipo: r.tipo, numero, data, ementa: r.ementa, fundamento: r.fundamento, considerandos: r.considerandos, corpo: r.corpo, assinante: r.assinante });

async function comArquivos(f, metodo, url, corpo, arquivos, cab = {}) {
  const fd = new FormData();
  fd.append('payload_json', JSON.stringify({ ...corpo, attachments: arquivos.map((a, k) => ({ id: k, filename: a.nome })) }));
  arquivos.forEach((a, k) => fd.append(`files[${k}]`, new Blob([a.bytes], { type: a.tipo }), a.nome));
  const r = await f(url, { method: metodo, headers: { 'User-Agent': 'ArautoALRP (alrp, 1.0)', ...cab }, body: fd });
  return { ok: r.ok, status: r.status, texto: r.ok ? '' : (await r.text()).slice(0, 300) };
}
const interno = i => `${API}/webhooks/${i.application_id}/${i.token}/messages/@original`;
const patchJson = (f, i, corpo) => f(interno(i), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
const seguinte = (f, i, corpo) => f(`${API}/webhooks/${i.application_id}/${i.token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ flags: 64, allowed_mentions: { parse: [] }, ...corpo }) });
const anexo = (i, nome) => ((i.message && i.message.attachments) || []).find(x => x.filename === nome);
async function lerRascunho(f, i) { const a = anexo(i, 'rascunho.json'); if (!a) throw new Error('Não achei o rascunho nesta mensagem. Use /atojudicial de novo.'); const r = await f(a.url); if (!r.ok) throw new Error('Não consegui ler o rascunho (' + r.status + '). Use o comando de novo.'); return r.json(); }
const rascunhoArq = r => ({ nome: 'rascunho.json', bytes: enc.encode(JSON.stringify(r)), tipo: 'application/json' });

const BOTOES = pub => [{ type: 1, components: [{ type: 2, style: 3, label: pub ? 'Publicar' : 'Finalizar', custom_id: 'jud:pub' }, { type: 2, style: 2, label: 'Editar', custom_id: 'jud:edit' }, { type: 2, style: 2, label: 'Mais texto', custom_id: 'jud:mais' }, { type: 2, style: 1, label: 'Nº e data', custom_id: 'jud:nd' }, { type: 2, style: 4, label: 'Cancelar', custom_id: 'jud:can' }] }];

// Prévia: o próprio texto (1ª parte, como vai sair) e as informações do bot embaixo; o PDF vai junto se o formato tiver PDF
async function previa(f, env, api, i, r) {
  const canal = env.STF_ATOS_CANAL_ID || i.channel_id, { numero, data, repetido, achou } = await numeroEData(env, api, canal, r.manual || {}, r.tipo);
  const d = doc(r, numero, data), fmt = formatoDe(r), emojis = await emojisDo(api, i.guild_id);
  const completo = fmt === 'm' ? mensagemJud(d, emojis) : divulgacaoJud(d, emojis), partes = divide(completo, LIMITE(r.nitro));
  const info = ['-# ─────────── prévia (só você vê) ───────────',
    `Formato: **${NOME_FORMATO[fmt]}**${fmt === 'm' ? ` — ${partes.length} parte(s) de até ${LIMITE(r.nitro).toLocaleString('pt-BR')} caracteres (${r.nitro ? 'com' : 'sem'} Nitro)${partes.length > 1 ? '; acima, só o começo' : ''}` : ''}.`,
    r.publico ? `Ao **Publicar**, sai em <#${canal}> para todos.` : 'Ao **Finalizar**, você recebe o texto pronto, só para você (nada sai no canal).',
    r.manual && (r.manual.numero || r.manual.data) ? `Número e data: **definidos por você** (${numeroEDataTxt(r.manual)}).` : `Número e data: **automáticos**${achou ? '' : ` (não achei ${TIPOS_JUD[r.tipo].nome.toLowerCase()}s anteriores em <#${canal}>: confira no botão **Nº e data**)`}.`,
    `Assina: **${r.assinante.tratamento} ${r.assinante.nome}**, Presidente do Supremo Tribunal Federal.`, r.corpo.modo === 'livre' ? 'Texto **livre**: a 1ª linha segue "RESOLVE," e as outras viram parágrafos (para artigos, comece com "Art. 1º").' : 'Texto em **artigos**, depois de "RESOLVE:".',
    ...(r.entrada.extras && r.entrada.extras.length ? [`Texto: **${r.entrada.extras.length + 1} blocos**. **Editar** mexe no 1º; **Mais texto** mostra o último para corrigir.`] : ['Texto longo? Use **Mais texto** para continuar (até 4.000 caracteres por vez).']),
    ...(repetido ? [`⚠️ Já existe ${TIPOS_JUD[r.tipo].nome.toLowerCase()} nº ${numero} em <#${canal}>.`] : []), ...r.avisos.map(a => '⚠️ ' + a)].join('\n');
  const topo = partes[0].slice(0, Math.max(200, 1990 - info.length - 2));
  const arquivos = [...(fmt !== 'm' ? [{ nome: 'previa_' + arquivoJud(r.tipo, numero, data), bytes: await geraPdfJud(d), tipo: 'application/pdf' }] : []), rascunhoArq(r)];
  const x = await comArquivos(f, 'PATCH', interno(i), { content: (topo + '\n\n' + info).slice(0, 2000), components: BOTOES(r.publico), allowed_mentions: { parse: [] } }, arquivos);
  if (!x.ok) throw new Error('O Discord recusou a prévia: ' + x.status + ' ' + x.texto);
}

async function reabrivel(f, i) {
  const r = await lerRascunho(f, i);
  await comArquivos(f, 'POST', `${API}/webhooks/${i.application_id}/${i.token}`, { flags: 64, content: '-# Achou um erro? **Reabrir prévia** traz de volta tudo o que você escreveu, para corrigir e gerar de novo.', components: [{ type: 1, components: [{ type: 2, style: 2, label: 'Reabrir prévia', custom_id: 'jud:reabre' }] }] }, [rascunhoArq(r)]);
}

async function finaliza(f, env, api, i) {
  const r = await lerRascunho(f, i), canal = env.STF_ATOS_CANAL_ID || i.channel_id, { numero, data } = await numeroEData(env, api, canal, r.manual || {}, r.tipo);
  const d = doc(r, numero, data), fmt = formatoDe(r), titulo = tituloJud(r.tipo, numero, data), emojis = await emojisDo(api, i.guild_id), completo = mensagemJud(d, emojis), div = divulgacaoJud(d, emojis);
  const arq = fmt !== 'm' ? [{ nome: arquivoJud(r.tipo, numero, data), bytes: await geraPdfJud(d), tipo: 'application/pdf' }] : [], cab = { Authorization: 'Bot ' + env.DISCORD_BOT_TOKEN };
  const erroCanal = st => new Error(st === 403 || st === 404 ? `O bot não consegue enviar em <#${canal}> (${st}). Dê a ele "Ver canal", "Enviar mensagens" e "Anexar arquivos" nesse canal.` : 'O Discord recusou a publicação: ' + st);
  if (r.publico) {
    if (fmt === 'p') { const x = await comArquivos(f, 'POST', `${API}/channels/${canal}/messages`, { content: div.slice(0, 2000), allowed_mentions: { parse: [] } }, arq, cab); if (!x.ok) throw erroCanal(x.status); }
    else {
      const partes = divide(completo, 2000);
      for (let k = 0; k < partes.length; k++) {
        const corpo = { content: partes[k], allowed_mentions: { parse: [] } };
        const x = k === partes.length - 1 && arq.length ? await comArquivos(f, 'POST', `${API}/channels/${canal}/messages`, corpo, arq, cab)
          : await f(`${API}/channels/${canal}/messages`, { method: 'POST', headers: { ...cab, 'Content-Type': 'application/json', 'User-Agent': 'ArautoALRP (alrp, 1.0)' }, body: JSON.stringify(corpo) }).then(y => ({ ok: y.ok, status: y.status }));
        if (!x.ok) throw erroCanal(x.status);
      }
    }
    await patchJson(f, i, { content: `✅ **${titulo}** publicado(a) em <#${canal}>.`, components: [], attachments: [] }); return;
  }
  if (fmt === 'p') { const x = await comArquivos(f, 'PATCH', interno(i), { content: `✅ **${titulo}** pronto(a) (só você vê). Poste o texto abaixo junto com o PDF anexado:\n\`\`\`\n${div.replace(/```/g, "'''")}\n\`\`\``.slice(0, 2000), components: [] }, arq); if (!x.ok) throw new Error('O Discord recusou a mensagem final: ' + x.status); return; }
  const partes = divide(completo, LIMITE(r.nitro));
  const x = await comArquivos(f, 'PATCH', interno(i), { content: `✅ **${titulo}** pronto(a) (só você vê). Abaixo, em ${partes.length} parte(s) de até ${LIMITE(r.nitro).toLocaleString('pt-BR')} caracteres (${r.nitro ? 'com' : 'sem'} Nitro), o texto para copiar e colar, na ordem.${arq.length ? ' O PDF está anexado.' : ''}`, components: [] }, arq);
  if (!x.ok) throw new Error('O Discord recusou a mensagem final: ' + x.status);
  for (let k = 0; k < partes.length; k++) {
    const y = await seguinte(f, i, { embeds: [{ title: `Parte ${k + 1} de ${partes.length}`, description: '```\n' + partes[k].replace(/```/g, "'''") + '\n```' }] });
    if (!y.ok) throw new Error('O Discord recusou a parte ' + (k + 1) + ' (' + y.status + ').');
  }
}

export async function trataJudicial(i, env, ctx, f, api) {
  if (!podeAtoJudicial(i.member, env)) return so_voce('Só o Presidente do Supremo Tribunal Federal (ou a administração) expede atos da Presidência do STF.');
  const cid = String((i.data && i.data.custom_id) || ''), segue = fn => { ctx.waitUntil(fn().catch(async e => { console.error('arauto judicial', e && e.message); await patchJson(f, i, { content: '❌ ' + String((e && e.message) || 'Erro inesperado.').slice(0, 1800), components: [], attachments: [] }); })); };
  if (i.type === 2) {
    const op = n => (i.data.options || []).find(o => o.name === n), tipo = (op('tipo') && op('tipo').value) || 'portaria';
    if (!tipoJudValido(tipo)) return so_voce('Tipo desconhecido.');
    return json(formularioJud(tipo, { publico: op('publico') ? !!op('publico').value : false, formato: (op('formato') && op('formato').value) || 'm', nitro: op('nitro') ? !!op('nitro').value : false }));
  }
  if (i.type === 5 && cid.startsWith('jud:form:')) {
    const [, , tipo, ...ro] = cid.split(':'), o = leOpcoes(ro);
    if (!tipoJudValido(tipo)) return so_voce('Tipo desconhecido. Use /atojudicial de novo.');
    const entrada = { ementa: valorDe(i, 'ementa'), fundamento: valorDe(i, 'fundamento'), considerandos: valorDe(i, 'considerandos'), corpo: valorDe(i, 'corpo'), numdata: valorDe(i, 'numdata') };
    try { montaRascunhoJud(entrada, tipo, env); } catch (e) { return so_voce('❌ ' + e.message); }
    const editando = !!anexo(i, 'rascunho.json');
    segue(async () => {
      if (editando) entrada.extras = ((await lerRascunho(f, i)).entrada.extras) || [];
      await previa(f, env, api, i, Object.assign(montaRascunhoJud(entrada, tipo, env), o));
    });
    return json({ type: i.message ? 6 : 5, data: i.message ? undefined : { flags: 64 } });
  }
  if (i.type === 3 && cid === 'jud:can') return json({ type: 7, data: { content: 'Cancelado. Nada foi publicado.', components: [], attachments: [] } });
  if (i.type === 3 && cid === 'jud:pub') { segue(async () => { await finaliza(f, env, api, i); await reabrivel(f, i); }); return json({ type: 7, data: { content: '⏳ Gerando o ato final...', components: [], attachments: [] } }); }
  if (i.type === 3 && cid === 'jud:edit') { try { const r = await lerRascunho(f, i); return json(formularioJud(r.tipo, r, r.entrada)); } catch (e) { return so_voce('❌ ' + e.message); } }
  if (i.type === 3 && cid === 'jud:reabre') { segue(async () => previa(f, env, api, i, await lerRascunho(f, i))); return json({ type: 6 }); }
  if (i.type === 3 && cid === 'jud:mais') {
    try {
      const r = await lerRascunho(f, i), ex = r.entrada.extras || [];
      return json({ type: 9, data: { custom_id: 'jud:maisform', title: 'Mais texto do ato', components: [
        ...(ex.length ? [campo('ultimo', `Bloco ${ex.length + 1} (o último; apague para tirar)`, 2, { max: 4000, valor: ex.at(-1) })] : []),
        campo('novo', 'Continuação (entra no fim do texto)', 2, { max: 4000, req: !ex.length, ph: 'Art. 8º... ou os próximos parágrafos' })] } });
    } catch (e) { return so_voce('❌ ' + e.message); }
  }
  if (i.type === 5 && cid === 'jud:maisform') {
    const ultimo = valorDe(i, 'ultimo'), novo = limpa(valorDe(i, 'novo')), temUltimo = (i.data.components || []).some(l => (l.components || []).some(c => c.custom_id === 'ultimo'));
    segue(async () => {
      const r = await lerRascunho(f, i), ex = [...(r.entrada.extras || [])];
      if (temUltimo) { if (limpa(ultimo)) ex[ex.length - 1] = ultimo; else ex.pop(); }
      if (novo) ex.push(novo);
      const n = Object.assign(montaRascunhoJud({ ...r.entrada, extras: ex }, r.tipo, env), { publico: r.publico, formato: r.formato, nitro: r.nitro });
      n.manual = r.manual; await previa(f, env, api, i, n);
    });
    return json({ type: 6 });
  }
  if (i.type === 3 && cid === 'jud:nd') {
    try { const r = await lerRascunho(f, i), m = r.manual || {}; return json({ type: 9, data: { custom_id: 'jud:ndform', title: 'Número e data do ato', components: [campo('numero', 'Número (vazio = automático)', 1, { max: 4, valor: m.numero, ph: 'Ex.: 3' }), campo('data', 'Data dd/mm/aaaa (vazio = relógio do RP)', 1, { max: 10, valor: m.data ? numeroEDataTxt({ data: m.data }) : '', ph: 'Ex.: 24/09/2006' })] } }); }
    catch (e) { return so_voce('❌ ' + e.message); }
  }
  if (i.type === 5 && cid === 'jud:ndform') {
    const num = limpa(valorDe(i, 'numero')), dat = limpa(valorDe(i, 'data')), m = numeroEDataManual([num, dat].filter(Boolean).join(', '));
    if (m.erro) return so_voce('❌ ' + m.erro);
    segue(async () => { const r = await lerRascunho(f, i); r.manual = m; r.entrada.numdata = numeroEDataTxt(m); await previa(f, env, api, i, r); });
    return json({ type: 6 });
  }
  return so_voce('Comando não reconhecido.');
}
