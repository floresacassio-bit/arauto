// /projeto: formulário → prévia (PDF) só para o autor → Finalizar (padrão: só para ele copiar) ou Publicar (opção "publico").
// Formato: PDF, mensagem de texto no modelo da Assembleia, ou os dois; a mensagem vem em partes de 2.000 (ou 4.000 com Nitro).
// Sem banco: o rascunho viaja na própria prévia (rascunho.json), como no /ato; a assinatura anexada vai junto (assinatura.png).
import { dataRP } from '../tempo.js';
import { lerPausa } from '../pausa.js';
import { CARGOS_ADMIN } from '../config.js';
import { limpa, numeroEDataManual, numeroEDataTxt } from '../atos/modelo.js';
import { TIPOS_PROJ, tipoProjValido, tituloProjeto, arquivoProjeto, autoresDe, autoriaTxt, artigosProjeto, paragrafosJustificativa, numerosProjeto, mensagemProjeto, divulgacaoProjeto, divide, LIMITE } from './modelo.js';
import { geraPdfProjeto } from './pdf.js';
import { validaAssinaturaPronta, MAX_BYTES } from '../atos/assinatura.js';

const API = 'https://discord.com/api/v10', enc = new TextEncoder();
const json = o => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
const so_voce = content => json({ type: 4, data: { content, flags: 64 } });
const lista = v => String(v || '').split(/[,\s;]+/).filter(Boolean);
export const DEPUTADOS_PADRAO = '1357867220394311791';   // cargo dos Deputados (o mesmo das convocações da Assembleia)
export const podeProjeto = (membro, env) => !!membro && (membro.roles || []).some(r => r in CARGOS_ADMIN || lista((env && env.CARGOS_DEPUTADOS_IDS) || DEPUTADOS_PADRAO).includes(String(r)));
export const ehInteracaoDeProjeto = i => (i.type === 2 && i.data && i.data.type === 1 && i.data.name === 'projeto') || ((i.type === 3 || i.type === 5) && String((i.data && i.data.custom_id) || '').startsWith('prj:'));
const apelidoDe = i => (i.member && (i.member.nick || (i.member.user && (i.member.user.global_name || i.member.user.username)))) || '';

// Opções que viajam no custom_id: público, formato (p/m/a), Nitro, regime de urgência
const opcoesId = (pub, fmt, nitro, urg) => `${pub ? 1 : 0}:${/^[pma]$/.test(fmt) ? fmt : 'p'}:${nitro ? 1 : 0}:${urg ? 1 : 0}`;
const leOpcoes = r => ({ publico: r[0] === '1', formato: /^[pma]$/.test(r[1] || '') ? r[1] : 'p', nitro: r[2] === '1', urgente: r[3] === '1' });
const idDe = o => opcoesId(o.publico, o.formato, o.nitro, o.urgente);
const NOME_FORMATO = { p: 'arquivo PDF', m: 'mensagem de texto', a: 'PDF e mensagem de texto' };

const campo = (id, label, estilo, { max, valor, req, ph } = {}) => ({ type: 1, components: [{ type: 4, custom_id: id, label, style: estilo, max_length: max, required: !!req, value: valor ? String(valor).slice(0, max) : undefined, placeholder: ph }] });
export function formularioProjeto(tipo, o, v = {}) {
  return { type: 9, data: { custom_id: `prj:form:${tipo}:${idDe(o)}`, title: `Novo: ${TIPOS_PROJ[tipo].nome}`.slice(0, 45), components: [
    campo('ementa', 'Ementa', 1, { max: 400, valor: v.ementa, req: true, ph: 'Ex.: Institui o Cadastro Nacional de... e dá outras providências.' }),
    campo('autores', 'Autoria (Nome - PARTIDO/UF, um por linha)', 2, { max: 600, valor: v.autores, ph: 'Ex.: Deputada Maria Souza - PT/RS. A 1ª linha assina primeiro. Vazio = você' }),
    // o campo só cabe 4.000 caracteres: o rótulo e a dica avisam que o resto entra depois, pelo botão "Mais texto" da prévia
    campo('corpo', 'Texto (artigos) — o resto vai na prévia', 2, { max: 4000, valor: v.corpo, req: true, ph: 'Art. 1º... (§ e incisos em linha própria). Não coube? Envie o que der e use "Mais texto" na prévia.' }),
    campo('justificativa', 'Justificativa (um parágrafo por linha)', 2, { max: 4000, valor: v.justificativa, ph: 'O problema; o que a proposta faz; custo e fonte (art. 86)' }),
    campo('numdata', 'Nº e data (opcional)', 1, { max: 60, valor: v.numdata, ph: 'Ex.: 7, 20/12/2006 (ou só o número, ou só a data). Vazio = automático' }),
  ] } };
}
const valorDe = (i, id) => { for (const l of (i.data.components || [])) for (const c of (l.components || [])) if (c.custom_id === id) return String(c.value || ''); return ''; };

export function montaRascunhoProjeto(entrada, tipo, apelido) {
  const e = { ementa: limpa(entrada.ementa), autores: limpa(entrada.autores), corpo: limpa(entrada.corpo), justificativa: limpa(entrada.justificativa), numdata: limpa(entrada.numdata), extras: (entrada.extras || []).map(limpa).filter(Boolean) };
  if (!e.corpo) throw new Error('O texto do projeto está vazio.');
  if (!e.ementa) throw new Error('Faltou a ementa.');
  const manual = numeroEDataManual(e.numdata); if (manual.erro) throw new Error(manual.erro);
  const autores = autoresDe(e.autores, apelido), avisos = [];
  if (!autores.length) throw new Error('Não consegui saber quem é o autor. Escreva "Nome - PARTIDO/UF" no campo Autoria.');
  if (autores.some(a => !a.partido || !a.uf)) avisos.push('Faltou partido e/ou UF de algum autor. Use "Nome - PARTIDO/UF" (ex.: Maria Souza - PT/RS).');
  const { artigos, acrescentou } = artigosProjeto([e.corpo, ...e.extras].join('\n'), tipo);
  if (acrescentou) avisos.push(`Acrescentei o artigo de vigência ("${TIPOS_PROJ[tipo].vig}").`);
  const justificativa = paragrafosJustificativa(e.justificativa);
  if (!justificativa.length) avisos.push('Sem justificativa: o projeto sai sem essa parte.');
  return { v: 1, tipo, entrada: e, ementa: /[.!?]$/.test(e.ementa) ? e.ementa : e.ementa + '.', autores, artigos, justificativa, manual, avisos };
}

async function numeroEData(env, api, canal, manual, tipo) {
  let data = manual.data;
  if (!data) { try { data = dataRP(Date.now(), lerPausa(env)); } catch (x) { throw new Error('A pausa do relógio está mal configurada: ' + x.message); } }
  if (!data) throw new Error('O relógio do RP está parado sem data. Digite a data à mão no botão "Nº e data".');
  const r = await api('GET', `/channels/${canal}/messages?limit=100`), msgs = r && r.ok && Array.isArray(r.json) ? r.json : [];
  const usados = numerosProjeto(msgs, tipo), minimo = Number(env['PROJETOS_ULTIMO_' + tipo.toUpperCase()]) || 0;
  return { numero: manual.numero || Math.max(minimo, ...usados) + 1, data, repetido: !!(manual.numero && usados.has(manual.numero)), achou: usados.size > 0 || minimo > 0 };
}
const doc = (r, numero, data, png) => ({ tipo: r.tipo, numero, data, ementa: r.ementa, autores: r.autores, artigos: r.artigos, justificativa: r.justificativa, assinatura: png ? validaAssinaturaPronta(png) : null });
// Assinatura que veio na mensagem (assinatura.png), ou null
const lerAssinatura = async (f, i) => { const a = anexo(i, 'assinatura.png'); if (!a) return null; const r = await f(a.url); if (!r.ok) throw new Error('Não consegui ler a assinatura (' + r.status + '). Use o comando de novo.'); return new Uint8Array(await r.arrayBuffer()); };
const comPng = (lista, png) => png ? [...lista, { nome: 'assinatura.png', bytes: png, tipo: 'image/png' }] : lista;
// Cabeçalho curto que acompanha o PDF
const cabecalho = (r, numero, data) => divulgacaoProjeto({ tipo: r.tipo, numero, data, ementa: r.ementa, autores: r.autores }, { urgente: r.urgente });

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
async function lerRascunho(f, i) { const a = anexo(i, 'rascunho.json'); if (!a) throw new Error('Não achei o rascunho nesta mensagem. Use /projeto de novo.'); const r = await f(a.url); if (!r.ok) throw new Error('Não consegui ler o rascunho (' + r.status + '). Use o comando de novo.'); return r.json(); }

const BOTOES = (pub) => [{ type: 1, components: [{ type: 2, style: 3, label: pub ? 'Publicar' : 'Finalizar', custom_id: 'prj:pub' }, { type: 2, style: 2, label: 'Editar', custom_id: 'prj:edit' }, { type: 2, style: 2, label: 'Mais texto', custom_id: 'prj:mais' }, { type: 2, style: 1, label: 'Nº e data', custom_id: 'prj:nd' }, { type: 2, style: 4, label: 'Cancelar', custom_id: 'prj:can' }] }];

async function previa(f, env, api, i, r, png) {
  const canal = env.PROJETOS_CANAL_ID || i.channel_id, { numero, data, repetido, achou } = await numeroEData(env, api, canal, r.manual || {}, r.tipo);
  const pdf = await geraPdfProjeto(doc(r, numero, data, png)), fmt = r.formato || 'p';
  const n = fmt === 'p' ? 0 : divide(mensagemProjeto(doc(r, numero, data)), LIMITE(r.nitro)).length;
  const texto = [cabecalho(r, numero, data), '', '-# ─────────── prévia (só você vê) ───────────',
    `Formato: **${NOME_FORMATO[fmt]}**${n ? ` (${n} parte(s) de até ${LIMITE(r.nitro).toLocaleString('pt-BR')} caracteres, ${r.nitro ? 'com' : 'sem'} Nitro)` : ''}.`,
    r.publico ? `Ao **Publicar**, sai em <#${canal}> para todos.` : 'Ao **Finalizar**, você recebe o projeto pronto, só para você (nada sai no canal).',
    r.manual && (r.manual.numero || r.manual.data) ? `Número e data: **definidos por você** (${numeroEDataTxt(r.manual)}).` : `Número e data: **automáticos**${achou ? '' : ` (não achei projetos anteriores em <#${canal}>: confira o número no botão **Nº e data**)`}.`,
    ...(r.entrada.extras && r.entrada.extras.length ? [`Texto dos artigos: **${r.entrada.extras.length + 1} blocos** (${[r.entrada.corpo, ...r.entrada.extras].join('\n').length.toLocaleString('pt-BR')} caracteres). **Editar** mexe no 1º; **Mais texto** mostra o último para corrigir.`] : ['Texto longo? Use **Mais texto** para continuar os artigos (até 4.000 caracteres por vez).']),
    png ? 'Assinatura: **a que você anexou** (no PDF, sobre o nome do 1º autor).' : 'Assinatura: só o nome (para incluir a imagem, use a opção `assinatura` do comando).',
    ...(repetido ? [`⚠️ Já existe um(a) ${TIPOS_PROJ[r.tipo].nome.toLowerCase()} nº ${numero} em <#${canal}>.`] : []), ...r.avisos.map(a => '⚠️ ' + a)].join('\n').slice(0, 1990);
  const x = await comArquivos(f, 'PATCH', interno(i), { content: texto, components: BOTOES(r.publico), allowed_mentions: { parse: [] } }, comPng([{ nome: 'previa_' + arquivoProjeto(r.tipo, numero, data, r.autores), bytes: pdf, tipo: 'application/pdf' }, { nome: 'rascunho.json', bytes: enc.encode(JSON.stringify(r)), tipo: 'application/json' }], png));
  if (!x.ok) throw new Error('O Discord recusou a prévia: ' + x.status + ' ' + x.texto);
}

// Depois de finalizar: guarda o rascunho numa mensagem só para o autor, com o botão de reabrir a prévia (o texto não se perde)
async function reabrivel(f, i) {
  const r = await lerRascunho(f, i), png = await lerAssinatura(f, i);
  await comArquivos(f, 'POST', `${API}/webhooks/${i.application_id}/${i.token}`, { flags: 64, content: '-# Achou um erro? **Reabrir prévia** traz de volta tudo o que você escreveu, para corrigir e gerar de novo.', components: [{ type: 1, components: [{ type: 2, style: 2, label: 'Reabrir prévia', custom_id: 'prj:reabre' }] }] }, comPng([{ nome: 'rascunho.json', bytes: enc.encode(JSON.stringify(r)), tipo: 'application/json' }], png));
}

async function finaliza(f, env, api, i) {
  const r = await lerRascunho(f, i), canal = env.PROJETOS_CANAL_ID || i.channel_id, { numero, data } = await numeroEData(env, api, canal, r.manual || {}, r.tipo);
  const png = await lerAssinatura(f, i), titulo = tituloProjeto(r.tipo, numero, data), fmt = r.formato || 'p', d = doc(r, numero, data, png);
  const arq = { nome: arquivoProjeto(r.tipo, numero, data, r.autores), bytes: await geraPdfProjeto(d), tipo: 'application/pdf' }, cab = { Authorization: 'Bot ' + env.DISCORD_BOT_TOKEN };
  const erroCanal = st => new Error(st === 403 || st === 404 ? `O bot não consegue enviar em <#${canal}> (${st}). Dê a ele "Ver canal", "Enviar mensagens" e "Anexar arquivos" nesse canal.` : 'O Discord recusou a publicação: ' + st);
  if (fmt === 'p') {
    const topo = cabecalho(r, numero, data);
    if (r.publico) {
      const x = await comArquivos(f, 'POST', `${API}/channels/${canal}/messages`, { content: topo, allowed_mentions: { parse: [] } }, [arq], cab); if (!x.ok) throw erroCanal(x.status);
      await patchJson(f, i, { content: `✅ **${titulo}** publicado em <#${canal}>.`, components: [], attachments: [] }); return;
    }
    const x = await comArquivos(f, 'PATCH', interno(i), { content: `✅ **${titulo}** pronto (só você vê). Texto para copiar:\n\`\`\`\n${topo}\n\`\`\``.slice(0, 1990), components: [] }, [arq]);
    if (!x.ok) throw new Error('O Discord recusou a mensagem final: ' + x.status); return;
  }
  const completo = mensagemProjeto(d), anexos = fmt === 'a' ? [arq] : [];
  if (r.publico) {
    const partes = divide(completo, 2000);
    for (let k = 0; k < partes.length; k++) {
      const corpo = { content: partes[k], allowed_mentions: { parse: [] } };
      const x = k === 0 && anexos.length ? await comArquivos(f, 'POST', `${API}/channels/${canal}/messages`, corpo, anexos, cab)
        : await f(`${API}/channels/${canal}/messages`, { method: 'POST', headers: { ...cab, 'Content-Type': 'application/json', 'User-Agent': 'ArautoALRP (alrp, 1.0)' }, body: JSON.stringify(corpo) }).then(y => ({ ok: y.ok, status: y.status }));
      if (!x.ok) throw erroCanal(x.status);
    }
    await patchJson(f, i, { content: `✅ **${titulo}** publicado em <#${canal}> em ${partes.length} mensagem(ns)${anexos.length ? ', com o PDF' : ''}.`, components: [], attachments: [] }); return;
  }
  const partes = divide(completo, LIMITE(r.nitro));
  const x = await comArquivos(f, 'PATCH', interno(i), { content: `✅ **${titulo}** pronto (só você vê). Abaixo, em ${partes.length} parte(s) de até ${LIMITE(r.nitro).toLocaleString('pt-BR')} caracteres (${r.nitro ? 'com' : 'sem'} Nitro), o texto para copiar e colar, na ordem.${anexos.length ? ' O PDF está anexado.' : ''}`, components: [] }, anexos);
  if (!x.ok) throw new Error('O Discord recusou a mensagem final: ' + x.status);
  for (let k = 0; k < partes.length; k++) {
    const y = await seguinte(f, i, { embeds: [{ title: `Parte ${k + 1} de ${partes.length}`, description: '```\n' + partes[k].replace(/```/g, "'''") + '\n```' }] });
    if (!y.ok) throw new Error('O Discord recusou a parte ' + (k + 1) + ' (' + y.status + ').');
  }
}

export async function trataProjeto(i, env, ctx, f, api, origem = '') {
  if (!podeProjeto(i.member, env)) return so_voce('Só Deputados e Deputadas (ou a administração) protocolam projetos.');
  const cid = String((i.data && i.data.custom_id) || ''), segue = fn => { ctx.waitUntil(fn().catch(async e => { console.error('arauto projeto', e && e.message); await patchJson(f, i, { content: '❌ ' + String((e && e.message) || 'Erro inesperado.').slice(0, 1800), components: [], attachments: [] }); })); };
  if (i.type === 2) {
    const op = n => (i.data.options || []).find(o => o.name === n), tipo = (op('tipo') && op('tipo').value) || 'pl';
    if (!tipoProjValido(tipo)) return so_voce('Tipo desconhecido.');
    const o = { publico: op('publico') ? !!op('publico').value : false, formato: (op('formato') && op('formato').value) || 'p', nitro: op('nitro') ? !!op('nitro').value : false, urgente: op('urgencia') ? !!op('urgencia').value : false };
    const idAnexo = op('assinatura') && op('assinatura').value, a = idAnexo && i.data.resolved && i.data.resolved.attachments && i.data.resolved.attachments[idAnexo];
    if (!idAnexo) return json(formularioProjeto(tipo, o));
    if (!a) return so_voce('Não consegui ler o arquivo da assinatura. Anexe de novo.');
    if (a.size > MAX_BYTES) return so_voce(`Esse arquivo é grande demais para ser a "assinatura pronta". Abra ${origem}/assinatura, solte a imagem lá, baixe a assinatura pronta e anexe esse arquivo.`);
    segue(async () => {   // confere a assinatura e devolve "Continuar" com ela junto (o formulário não pode abrir depois de uma espera)
      const r = await f(a.url); if (!r.ok) throw new Error('Não consegui baixar a imagem enviada (' + r.status + '). Tente anexar de novo.');
      const bytes = new Uint8Array(await r.arrayBuffer()), ass = validaAssinaturaPronta(bytes, origem);
      const cont = { type: 2, style: 3, label: 'Continuar', custom_id: `prj:cont:${tipo}:${idDe(o)}` }, can = { type: 2, style: 4, label: 'Cancelar', custom_id: 'prj:can' };
      const x = await comArquivos(f, 'PATCH', interno(i), { content: `✅ Assinatura recebida (${ass.w}×${ass.h}). Clique em **Continuar** para preencher o(a) **${TIPOS_PROJ[tipo].nome}**.`, components: [{ type: 1, components: [cont, can] }] }, [{ nome: 'assinatura.png', bytes, tipo: 'image/png' }]);
      if (!x.ok) throw new Error('O Discord recusou a mensagem: ' + x.status);
    });
    return json({ type: 5, data: { flags: 64 } });
  }
  if (i.type === 3 && cid.startsWith('prj:cont:')) { const [, , tipo, ...ro] = cid.split(':'); return tipoProjValido(tipo) ? json(formularioProjeto(tipo, leOpcoes(ro))) : so_voce('Tipo desconhecido.'); }
  if (i.type === 5 && cid.startsWith('prj:form:')) {
    const [, , tipo, ...ro] = cid.split(':'), o = leOpcoes(ro);
    if (!tipoProjValido(tipo)) return so_voce('Tipo desconhecido. Use /projeto de novo.');
    const entrada = { ementa: valorDe(i, 'ementa'), autores: valorDe(i, 'autores'), corpo: valorDe(i, 'corpo'), justificativa: valorDe(i, 'justificativa'), numdata: valorDe(i, 'numdata') };
    const editando = !!anexo(i, 'rascunho.json');
    try { montaRascunhoProjeto(entrada, tipo, apelidoDe(i)); } catch (e) { return so_voce('❌ ' + e.message); }   // erro logo, sem apagar a prévia
    segue(async () => {
      if (editando) entrada.extras = ((await lerRascunho(f, i)).entrada.extras) || [];   // Editar mexe no 1º bloco; os de "Mais texto" ficam
      const r = Object.assign(montaRascunhoProjeto(entrada, tipo, apelidoDe(i)), o);
      const png = await lerAssinatura(f, i); if (png) validaAssinaturaPronta(png, origem); await previa(f, env, api, i, r, png);
    });
    return json({ type: i.message ? 6 : 5, data: i.message ? undefined : { flags: 64 } });
  }
  if (i.type === 3 && cid === 'prj:can') return json({ type: 7, data: { content: 'Cancelado. Nada foi publicado.', components: [], attachments: [] } });
  if (i.type === 3 && cid === 'prj:pub') { segue(async () => { await finaliza(f, env, api, i); await reabrivel(f, i); }); return json({ type: 7, data: { content: '⏳ Gerando o projeto final...', components: [], attachments: [] } }); }
  if (i.type === 3 && cid === 'prj:edit') { try { const r = await lerRascunho(f, i); return json(formularioProjeto(r.tipo, r, r.entrada)); } catch (e) { return so_voce('❌ ' + e.message); } }
  if (i.type === 3 && cid === 'prj:reabre') {   // depois de finalizar: a prévia volta, com tudo o que foi escrito, para corrigir
    segue(async () => { const r = await lerRascunho(f, i); await previa(f, env, api, i, r, await lerAssinatura(f, i)); });
    return json({ type: 6 });
  }
  if (i.type === 3 && cid === 'prj:mais') {   // continua os artigos: o último bloco (para corrigir ou apagar) e um novo
    try {
      const r = await lerRascunho(f, i), ex = r.entrada.extras || [];
      return json({ type: 9, data: { custom_id: 'prj:maisform', title: 'Mais texto dos artigos', components: [
        ...(ex.length ? [campo('ultimo', `Bloco ${ex.length + 1} (o último; apague para tirar)`, 2, { max: 4000, valor: ex.at(-1) })] : []),
        campo('novo', 'Continuação (entra no fim dos artigos)', 2, { max: 4000, req: !ex.length, ph: 'Art. 12. ... (ou continue as linhas do texto)' })] } });
    } catch (e) { return so_voce('❌ ' + e.message); }
  }
  if (i.type === 5 && cid === 'prj:maisform') {
    const ultimo = valorDe(i, 'ultimo'), novo = limpa(valorDe(i, 'novo')), temUltimo = (i.data.components || []).some(l => (l.components || []).some(c => c.custom_id === 'ultimo'));
    segue(async () => {
      const r = await lerRascunho(f, i), ex = [...(r.entrada.extras || [])];
      if (temUltimo) { if (limpa(ultimo)) ex[ex.length - 1] = ultimo; else ex.pop(); }
      if (novo) ex.push(novo);
      const n = Object.assign(montaRascunhoProjeto({ ...r.entrada, extras: ex }, r.tipo, apelidoDe(i)), { publico: r.publico, formato: r.formato, nitro: r.nitro, urgente: r.urgente });
      n.manual = r.manual; await previa(f, env, api, i, n, await lerAssinatura(f, i));
    });
    return json({ type: 6 });
  }
  if (i.type === 3 && cid === 'prj:nd') {
    try { const r = await lerRascunho(f, i), m = r.manual || {}; return json({ type: 9, data: { custom_id: 'prj:ndform', title: 'Número e data do projeto', components: [campo('numero', 'Número (vazio = automático)', 1, { max: 4, valor: m.numero, ph: 'Ex.: 7' }), campo('data', 'Data dd/mm/aaaa (vazio = relógio do RP)', 1, { max: 10, valor: m.data ? numeroEDataTxt({ data: m.data }) : '', ph: 'Ex.: 20/12/2006' })] } }); }
    catch (e) { return so_voce('❌ ' + e.message); }
  }
  if (i.type === 5 && cid === 'prj:ndform') {
    const num = limpa(valorDe(i, 'numero')), dat = limpa(valorDe(i, 'data')), m = numeroEDataManual([num, dat].filter(Boolean).join(', '));
    if (m.erro) return so_voce('❌ ' + m.erro);
    segue(async () => { const r = await lerRascunho(f, i); r.manual = m; r.entrada.numdata = numeroEDataTxt(m); await previa(f, env, api, i, r, await lerAssinatura(f, i)); });
    return json({ type: 6 });
  }
  return so_voce('Comando não reconhecido.');
}
