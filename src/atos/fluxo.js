// /ato: formulário → (IA opcional) → prévia em PDF só para o autor → Publicar / Editar / Cancelar.
// Sem banco de dados: o rascunho viaja dentro da própria mensagem de prévia (rascunho.json), a assinatura enviada vai junto
// (assinatura.png) e o próximo número é lido do que já foi publicado no canal.
import { dataRP } from '../tempo.js';
import { lerPausa } from '../pausa.js';
import { CARGOS_ADMIN, ATOS } from '../config.js';
import { geraPdf, montaAto } from './pdf.js';
import { organizaComIA } from './ia.js';
import { validaAssinaturaPronta, ErroAssinatura, MAX_BYTES } from './assinatura.js';
import { TIPOS, tipoValido, limpa, fundamento as fundamentoDe, itensDe, comVigencia, assinantesDe, autoridadeDe, proximoNumero, tituloAto, nomeArquivo, numeroEDataManual, numeroEDataTxt, numerosDe, divulgacao, mensagemAto, divide, LIMITE, considerandosDe, orgaoDe, FUNDAMENTO_PADRAO } from './modelo.js';

const json = o => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
const so_voce = content => json({ type: 4, data: { content, flags: 64 } });
const API = 'https://discord.com/api/v10';
const enc = new TextEncoder();
const botoes = (...b) => [{ type: 1, components: b }];
const B = { pub: { type: 2, style: 3, label: 'Publicar', custom_id: 'ato:pub' }, edit: { type: 2, style: 2, label: 'Editar', custom_id: 'ato:edit' }, mais: { type: 2, style: 2, label: 'Mais texto', custom_id: 'ato:mais' }, nd: { type: 2, style: 1, label: 'Nº e data', custom_id: 'ato:nd' }, can: { type: 2, style: 4, label: 'Cancelar', custom_id: 'ato:can' } };
const BOTOES = botoes(B.pub, B.edit, B.mais, B.nd, B.can);
const BOTOES_PRIVADO = botoes({ ...B.pub, label: 'Finalizar' }, B.edit, B.mais, B.nd, B.can);

const semAcento = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const norm = t => semAcento(t).replace(/\s+/g, ' ').trim().toUpperCase();
const lista = v => String(v || '').split(/[,\s;]+/).filter(Boolean);
const papeis = membro => (membro && membro.roles) || [];

// Quem é "Presidente" para o bot: cargo CARGO_PRESIDENTE_ID ou administração. Só esses usam a assinatura embutida do Presidente.
export const ehPresidente = (membro, env) => papeis(membro).some(r => r in CARGOS_ADMIN || (env && env.CARGO_PRESIDENTE_ID && r === String(env.CARGO_PRESIDENTE_ID)));
// Quem pode emitir atos: Presidente, administração ou qualquer cargo do Executivo (CARGOS_EXECUTIVO_IDS = IDs separados por vírgula)
export const podeAto = (membro, env) => !!membro && (ehPresidente(membro, env) || papeis(membro).some(r => lista(env && env.CARGOS_EXECUTIVO_IDS).includes(String(r))));

export const ehInteracaoDeAto = i => (i.type === 2 && i.data && i.data.type === 1 && i.data.name === 'ato') || ((i.type === 3 || i.type === 5) && String((i.data && i.data.custom_id) || '').startsWith('ato:'));

const apelidoDe = i => (i.member && (i.member.nick || (i.member.user && (i.member.user.global_name || i.member.user.username)))) || '';

// ---- Formulário ----
const campo = (id, label, estilo, { max, valor, req, ph } = {}) => ({ type: 1, components: [{ type: 4, custom_id: id, label, style: estilo, max_length: max, required: !!req, value: valor ? String(valor).slice(0, max) : undefined, placeholder: ph }] });
const RODAPE = { decreto: 'Este Decreto', portaria: 'Esta Portaria', instrucao: 'Esta Instrução Normativa' };
// Opções do comando que viajam junto (no custom_id): ia, público, formato (p = PDF, m = mensagem, a = os dois) e Nitro
export const opcoesId = (ia, publico, formato = 'p', nitro = false) => `${ia ? 1 : 0}:${publico ? 1 : 0}:${/^[pma]$/.test(formato) ? formato : 'p'}:${nitro ? 1 : 0}`;
const leOpcoes = partes => ({ ia: partes[0] === '1', publico: partes[1] === '1', formato: /^[pma]$/.test(partes[2] || '') ? partes[2] : 'p', nitro: partes[3] === '1' });
export function formulario(tipo, ia, v = {}, publico = false, formato = 'p', nitro = false) {
  const T = TIPOS[tipo], art = T.estilo === 'artigos';
  return { type: 9, data: { custom_id: `ato:form:${tipo}:${opcoesId(ia, publico, formato, nitro)}`, title: `Novo ato: ${T.nome}`.slice(0, 45), components: [
    campo('ementa', art ? 'Ementa (vazio = a IA sugere)' : 'Assunto (vazio = a IA sugere)', 1, { max: 400, valor: v.ementa, ph: art ? 'Ex.: Nomeia Fulano para o cargo de...' : 'Ex.: Encaminha projeto de lei ao Congresso' }),
    campo('fundamento', art ? 'Fundamento legal (opcional)' : 'Saudação / abertura (opcional)', 2, { max: 800, valor: v.fundamento, ph: art ? `Continua "O/A <CARGO>,": no uso da atribuição que lhe confere o art. 93, ${T.verbo}:` : 'Ex.: Senhores Membros da Assembleia Nacional,' }),
    // o campo só cabe 4.000 caracteres: o rótulo e a dica avisam que o resto entra depois, pelo botão "Mais texto" da prévia
    campo('corpo', art ? 'Texto (artigos) — o resto vai na prévia' : 'Texto (parágrafos) — o resto vai na prévia', 2, { max: 4000, valor: v.corpo, req: true, ph: art ? 'Solto ou em Art. 1º, Art. 2º... Não coube tudo? Envie o que der e use "Mais texto" na prévia.' : 'Um parágrafo por linha. Não coube tudo? Envie o que der e use "Mais texto" na prévia.' }),
    campo('assinam', 'Quem assina e referenda', 2, { max: 600, valor: v.assinam, ph: 'Linha 1: Nome - Cargo (quem assina). Depois: Referenda: Nome - Cargo. Vazio = você (ou o Presidente)' }),
    art ? campo('considerandos', 'Considerandos (opcional, um por linha)', 2, { max: 1500, valor: v.considerandos, ph: 'Ex.: a necessidade de... (vazio = sem considerandos). Nº e data: botão na prévia' })
        : campo('numdata', 'Nº e data (opcional)', 1, { max: 60, valor: v.numdata, ph: 'Ex.: 26, 20/12/2006 (ou só o número, ou só a data). Vazio = automático' }),
  ] } };
}
const valorDe = (i, id) => { for (const l of (i.data.components || [])) for (const c of (l.components || [])) if (c.custom_id === id) return String(c.value || ''); return ''; };

// ---- Quem assina ----
// Devolve { assinante: { nome, cargo, padrao, imagem }, referendas, avisos }. `imagem` = há assinatura enviada (assinatura.png)
export function quemAssina(env, tipo, membro, apelido, txt, imagem) {
  const T = TIPOS[tipo], { assina, referendas } = assinantesDe(txt), avisos = [], ehPres = ehPresidente(membro, env);
  const presNome = env.PRESIDENTE_NOME || ATOS.PRESIDENTE_NOME;
  let nome, cargo = '';
  if (assina) { nome = assina.nome; cargo = assina.cargo; }
  else if (T.presidente && ehPres) { nome = presNome; cargo = 'Presidente da República'; }
  else nome = limpa(apelido).toUpperCase();
  if (!nome) throw new Error('Não consegui saber quem assina. Escreva no campo "Quem assina e referenda": Nome - Cargo.');
  if (!cargo && T.presidente && norm(nome) === norm(presNome) && ehPres) cargo = 'Presidente da República';
  const ehOPresidente = norm(nome) === norm(ATOS.PRESIDENTE_NOME);   // a assinatura embutida é a dele
  let padrao = false;
  if (!imagem && ehOPresidente) { if (ehPres) padrao = true; else avisos.push('A assinatura do Presidente só é aplicada por quem tem o cargo de Presidente (ou a administração): o ato saiu só com o nome. Para assinar por outra pessoa, anexe a assinatura dela.'); }
  if (T.estilo === 'artigos' && !autoridadeDe(tipo, cargo)) throw new Error(`Faltou o cargo de quem assina. No campo "Quem assina e referenda" escreva "Nome - Cargo" (ex.: Maria Souza - Ministra da Justiça): ${T.nome === 'Decreto' ? 'o decreto' : 'o ato'} começa com "O/A <CARGO>, no uso das atribuições...".`);
  if (!imagem && !padrao) avisos.push('Sem imagem de assinatura: o nome sai sozinho. Para incluir a assinatura, use a opção "assinatura" do comando.');
  return { assinante: { nome, cargo, padrao, imagem: !!imagem }, referendas, avisos };
}

// Entrada do jogador → rascunho pronto. `ia` liga o Gemma; sem ele (ou se falhar) vale o texto como veio.
export async function montaRascunho(env, entrada, ia, { tipo = 'decreto', membro = null, apelido = '', imagem = false } = {}) {
  if (!tipoValido(tipo)) throw new Error('Tipo de ato desconhecido: ' + tipo);
  const T = TIPOS[tipo], avisos = []; let base = null, usouIA = false;
  const e = { ementa: limpa(entrada.ementa), fundamento: limpa(entrada.fundamento), corpo: limpa(entrada.corpo), assinam: limpa(entrada.assinam), numdata: limpa(entrada.numdata), considerandos: limpa(entrada.considerandos), extras: (entrada.extras || []).map(limpa).filter(Boolean) };
  const corpo = [e.corpo, ...e.extras].join('\n');   // o 1º bloco (formulário) e os de "Mais texto"
  const manual = numeroEDataManual(e.numdata); if (manual.erro) throw new Error(manual.erro);
  const quem = quemAssina(env, tipo, membro, apelido, e.assinam, imagem);   // antes da IA: se faltar o cargo, avisa logo
  if (ia) {
    const r = await organizaComIA(env.AI, { ...e, corpo }, { tipo });
    if (r.ok) { base = r.dados; usouIA = true; } else avisos.push('Formatei sem a IA: ' + r.motivo + '.');
  }
  if (!base) base = { ementa: e.ementa, fundamento: e.fundamento, artigos: itensDe(corpo, tipo) };
  if (!base.artigos.length) throw new Error('O texto do ato está vazio.');
  const ementa = (e.ementa || base.ementa || '').replace(/\s+/g, ' ').trim();
  if (!ementa) throw new Error('Faltou a ementa (e a IA não sugeriu uma). Escreva a ementa, por exemplo: "Dispõe sobre...".');
  if (usouIA && !e.ementa) avisos.push('A ementa foi sugerida pela IA: confira.');
  const v = comVigencia(base.artigos, tipo);
  if (v.acrescentou) avisos.push(`Acrescentei o artigo de vigência ("${T.demo} entra em vigor na data de sua publicação"), que todo ato desse tipo tem.`);
  // Fundamento em branco: o padrão do órgão de quem assina (Presidência, PCM ou ministério)
  const fundTxt = base.fundamento || e.fundamento || (T.estilo === 'artigos' ? FUNDAMENTO_PADRAO[orgaoDe(quem.assinante.cargo).tipo] : '');
  return { v: 2, tipo, ia: !!ia, usouIA, entrada: e, ato: { ementa: /[.!?]$/.test(ementa) ? ementa : ementa + '.', fundamento: fundamentoDe(fundTxt, tipo), considerandos: T.estilo === 'artigos' ? considerandosDe(e.considerandos) : [], artigos: v.artigos }, referendas: quem.referendas, assinante: quem.assinante, manual, avisos: [...avisos, ...quem.avisos] };
}

// Número e data do momento: os digitados à mão (manual) valem; o que faltar vem do canal (próximo número da série) e do relógio do RP
const MINIMO = { atos: 'ATOS_ULTIMO_NUMERO', mensagem: 'ATOS_ULTIMO_MENSAGEM', oficio: 'ATOS_ULTIMO_OFICIO', instrucao: 'ATOS_ULTIMO_INSTRUCAO' };
async function numeroEData(env, api, canalId, manual = {}, tipo = 'decreto') {
  let data = manual.data;
  if (!data) { try { data = dataRP(Date.now(), lerPausa(env)); } catch (e) { throw new Error('A pausa do relógio está mal configurada: ' + e.message); } }
  if (!data) throw new Error('O relógio do RP está parado em uma pausa, sem data de RP. Digite a data à mão no botão "Nº e data" ou tente quando o RP estiver rodando.');
  let msgs = []; const r = canalId ? await api('GET', `/channels/${canalId}/messages?limit=100`) : null;
  if (r && r.ok && Array.isArray(r.json)) msgs = r.json;
  const repetido = manual.numero && numerosDe(msgs, tipo).has(manual.numero);
  return { numero: manual.numero || proximoNumero(msgs, env[MINIMO[TIPOS[tipo].seq]], tipo), data, leu: !!(r && r.ok), repetido: !!repetido };
}

const montaDoRascunho = (env, rasc, numero, data, png) => {
  const a = rasc.assinante || { nome: env.PRESIDENTE_NOME || ATOS.PRESIDENTE_NOME, cargo: 'Presidente da República', padrao: true };
  let imagem = null; if (a.imagem) { if (!png) throw new Error('A imagem da assinatura se perdeu. Comece de novo com o comando.'); imagem = validaAssinaturaPronta(png); imagem = { alfaPng: imagem.alfaPng, tinta: imagem.tinta }; }
  return montaAto({ tipo: rasc.tipo, numero, data, ementa: rasc.ato.ementa, fundamento: rasc.ato.fundamento, considerandos: rasc.ato.considerandos || [], artigos: rasc.ato.artigos, referendas: rasc.referendas, assinante: { nome: a.nome, cargo: a.cargo, padrao: !!a.padrao, imagem } });
};

// Envia/edita mensagem com arquivos (multipart). `corpo` = campos da mensagem; `arquivos` = [{ nome, bytes, tipo }]
async function comArquivos(f, metodo, url, corpo, arquivos, cab = {}) {
  const fd = new FormData();
  fd.append('payload_json', JSON.stringify({ ...corpo, attachments: arquivos.map((a, k) => ({ id: k, filename: a.nome })) }));
  arquivos.forEach((a, k) => fd.append(`files[${k}]`, new Blob([a.bytes], { type: a.tipo }), a.nome));
  const r = await f(url, { method: metodo, headers: { 'User-Agent': 'ArautoALRP (alrp, 1.0)', ...cab }, body: fd });
  return { ok: r.ok, status: r.status, texto: r.ok ? '' : (await r.text()).slice(0, 300) };
}
const interno = i => `https://discord.com/api/v10/webhooks/${i.application_id}/${i.token}/messages/@original`;
const patchJson = (f, i, corpo) => f(interno(i), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });

const anexo = (i, nome) => ((i.message && i.message.attachments) || []).find(x => x.filename === nome);
async function baixa(f, a, quando) { const r = await f(a.url); if (!r.ok) throw new Error(`Não consegui ler ${quando} (${r.status}). Use o comando de novo.`); return r; }
const lerRascunho = async (f, i) => { const a = anexo(i, 'rascunho.json'); if (!a) throw new Error('Não achei o rascunho nesta mensagem. Use /ato de novo.'); return (await baixa(f, a, 'o rascunho')).json(); };
// Assinatura que veio junto na mensagem (assinatura.png), ou null
const lerAssinatura = async (f, i) => { const a = anexo(i, 'assinatura.png'); return a ? new Uint8Array(await (await baixa(f, a, 'a assinatura')).arrayBuffer()) : null; };

async function mostraPrevia(f, env, api, i, rasc, png) {
  const canal = env.ATOS_CANAL_ID || i.channel_id;
  const { numero, data, repetido } = await numeroEData(env, api, canal, rasc.manual || {}, rasc.tipo);
  const ato = montaDoRascunho(env, rasc, numero, data, png);
  const pdf = await geraPdf(ato), titulo = tituloAto(rasc.tipo, numero, data), manual = rasc.manual && (rasc.manual.numero || rasc.manual.data);
  const div = divulgacao({ tipo: rasc.tipo, numero, data, ementa: rasc.ato.ementa, assinante: rasc.assinante });
  const fmt = rasc.formato || 'p', nPartes = fmt === 'p' ? 0 : divide(textoMensagem(rasc, numero, data), LIMITE(rasc.nitro)).length;
  const texto = [`📄 **Prévia — ${titulo}**`, '', div, '', `Formato: **${NOME_FORMATO[fmt]}**${nPartes ? ` (${nPartes} parte(s) de até ${LIMITE(rasc.nitro).toLocaleString('pt-BR')} caracteres, ${rasc.nitro ? 'com' : 'sem'} Nitro)` : ''}.`, rasc.publico ? `Confira o PDF abaixo. Ao **Publicar**, o texto acima e o PDF saem em <#${canal}> para todos, assinados por **${rasc.assinante.nome}**.` : `Confira o PDF abaixo. Ao **Finalizar**, você recebe o texto pronto para copiar e o PDF final, só para você (nada sai no canal). Assinado por **${rasc.assinante.nome}**.`, manual ? `Número e data: **definidos por você** (${numeroEDataTxt(rasc.manual)}); o que faltou é automático. Use **Nº e data** para mudar.` : 'Número e data: **automáticos** (próximo número da série no canal e data do relógio do RP, conferidos na hora de publicar). Use **Nº e data** para escolher à mão.', ...(rasc.entrada.extras && rasc.entrada.extras.length ? [`Texto: **${rasc.entrada.extras.length + 1} blocos** (${[rasc.entrada.corpo, ...rasc.entrada.extras].join('\n').length.toLocaleString('pt-BR')} caracteres). **Editar** mexe no 1º; **Mais texto** mostra o último para corrigir.`] : ['Texto longo? Use **Mais texto** para continuar (até 4.000 caracteres por vez).']), ...(repetido ? [`⚠️ Já existe um ato nº ${numero} publicado em <#${canal}>.`] : []), ...rasc.avisos.map(a => '⚠️ ' + a)].join('\n').slice(0, 1990);
  const arquivos = [{ nome: 'previa_' + nomeArquivo(rasc.tipo, numero, data), bytes: pdf, tipo: 'application/pdf' }, { nome: 'rascunho.json', bytes: enc.encode(JSON.stringify(rasc)), tipo: 'application/json' }];
  if (png) arquivos.push({ nome: 'assinatura.png', bytes: png, tipo: 'image/png' });
  const r = await comArquivos(f, 'PATCH', interno(i), { content: texto, components: rasc.publico ? BOTOES : BOTOES_PRIVADO }, arquivos);
  if (!r.ok) throw new Error('O Discord recusou a prévia: ' + r.status + ' ' + r.texto);
}

// Texto completo do ato (modo mensagem) e as partes para colar
const textoMensagem = (rasc, numero, data) => mensagemAto({ tipo: rasc.tipo, numero, data, ementa: rasc.ato.ementa, fundamento: rasc.ato.fundamento, considerandos: rasc.ato.considerandos || [], artigos: rasc.ato.artigos, assinante: rasc.assinante, referendas: rasc.referendas || [] });
const NOME_FORMATO = { p: 'arquivo PDF', m: 'mensagem de texto', a: 'PDF e mensagem de texto' };
// Mensagem a mais na resposta (só para quem pediu)
const seguinte = (f, i, corpo) => f(`${API}/webhooks/${i.application_id}/${i.token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ flags: 64, allowed_mentions: { parse: [] }, ...corpo }) });
// Cada parte num bloco de código (dentro de um embed, que aceita até 4.096 caracteres), para copiar inteira
async function mandaPartes(f, i, partes) {
  for (let k = 0; k < partes.length; k++) {
    const r = await seguinte(f, i, { embeds: [{ title: `Parte ${k + 1} de ${partes.length}`, description: '```\n' + partes[k].replace(/```/g, "'''") + '\n```' }] });
    if (!r.ok) throw new Error('O Discord recusou a parte ' + (k + 1) + ' (' + r.status + ').');
  }
}

const erroEfemero = (f, i, msg) => patchJson(f, i, { content: '❌ ' + String(msg).slice(0, 1800), components: [], attachments: [] });

// Depois de finalizar: guarda o rascunho numa mensagem só para o autor, com o botão de reabrir a prévia (o texto não se perde)
async function reabrivel(f, i) {
  const rasc = await lerRascunho(f, i), png = rasc.assinante && rasc.assinante.imagem ? await lerAssinatura(f, i) : null;
  const arquivos = [{ nome: 'rascunho.json', bytes: enc.encode(JSON.stringify(rasc)), tipo: 'application/json' }];
  if (png) arquivos.push({ nome: 'assinatura.png', bytes: png, tipo: 'image/png' });
  await comArquivos(f, 'POST', `${API}/webhooks/${i.application_id}/${i.token}`, { flags: 64, content: '-# Achou um erro? **Reabrir prévia** traz de volta tudo o que você escreveu, para corrigir e gerar de novo.', components: botoes({ type: 2, style: 2, label: 'Reabrir prévia', custom_id: 'ato:reabre' }) }, arquivos);
}

async function publica(f, env, api, i) {
  const rasc = await lerRascunho(f, i), png = rasc.assinante && rasc.assinante.imagem ? await lerAssinatura(f, i) : null, canal = env.ATOS_CANAL_ID || i.channel_id;
  const { numero, data } = await numeroEData(env, api, canal, rasc.manual || {}, rasc.tipo);
  const ato = montaDoRascunho(env, rasc, numero, data, png), pdf = await geraPdf(ato), titulo = tituloAto(rasc.tipo, numero, data);
  const div = divulgacao({ tipo: rasc.tipo, numero, data, ementa: rasc.ato.ementa, assinante: rasc.assinante }).slice(0, 1990);
  const msg = { content: div, allowed_mentions: { parse: [] } }, arq = { nome: nomeArquivo(rasc.tipo, numero, data), bytes: pdf, tipo: 'application/pdf' };
  const bloco = '```\n' + div.replace(/```/g, "'''") + '\n```', fmt = rasc.formato || 'p';
  if (fmt !== 'p') {   // mensagem de texto (ou PDF e mensagem)
    const completo = textoMensagem(rasc, numero, data), partes = divide(completo, LIMITE(rasc.nitro)), anexos = fmt === 'a' ? [arq] : [];
    if (rasc.publico) {   // o bot posta no canal: o limite dele é sempre 2.000 por mensagem
      const doBot = divide(completo, 2000);
      for (let k = 0; k < doBot.length; k++) {
        const corpo = { content: doBot[k], allowed_mentions: { parse: [] } }, cab = { Authorization: 'Bot ' + env.DISCORD_BOT_TOKEN };
        const r = k === 0 && anexos.length ? await comArquivos(f, 'POST', `${API}/channels/${canal}/messages`, corpo, anexos, cab)
          : await f(`${API}/channels/${canal}/messages`, { method: 'POST', headers: { ...cab, 'Content-Type': 'application/json', 'User-Agent': 'ArautoALRP (alrp, 1.0)' }, body: JSON.stringify(corpo) }).then(x => ({ ok: x.ok, status: x.status, texto: '' }));
        if (!r.ok) throw new Error(r.status === 403 || r.status === 404 ? `O bot não consegue enviar em <#${canal}> (${r.status}). Dê a ele "Ver canal", "Enviar mensagens" e "Anexar arquivos" nesse canal.` : 'O Discord recusou a publicação: ' + r.status);
      }
      await patchJson(f, i, { content: `✅ **${titulo}** publicado em <#${canal}> em ${doBot.length} mensagem(ns)${anexos.length ? ', com o PDF' : ''}.`, components: [], attachments: [] });
      return;
    }
    const aviso = `✅ **${titulo}** pronto (só você vê). Abaixo, em ${partes.length} parte(s) de até ${LIMITE(rasc.nitro).toLocaleString('pt-BR')} caracteres (${rasc.nitro ? 'com' : 'sem'} Nitro), o texto para copiar e colar, na ordem.${anexos.length ? ' O PDF está anexado.' : ''}`;
    const x = await comArquivos(f, 'PATCH', interno(i), { content: aviso, components: [] }, anexos);
    if (!x.ok) throw new Error('O Discord recusou a mensagem final: ' + x.status + ' ' + x.texto);
    await mandaPartes(f, i, partes);
    return;
  }
  if (!rasc.publico) {   // padrão: nada vai para o canal; o autor recebe o texto e o PDF para postar ele mesmo
    const x = await comArquivos(f, 'PATCH', interno(i), { content: `✅ **${titulo}** pronto (só você vê). Texto para copiar:\n${bloco}\nPoste o texto e o PDF onde quiser; para o número seguinte sair certo, o PDF precisa ir para <#${canal}>.`.slice(0, 1990), components: [] }, [arq]);
    if (!x.ok) throw new Error('O Discord recusou a mensagem final: ' + x.status + ' ' + x.texto);
    return;
  }
  const r = await comArquivos(f, 'POST', `${API}/channels/${canal}/messages`, msg, [arq], { Authorization: 'Bot ' + env.DISCORD_BOT_TOKEN });
  if (!r.ok) throw new Error(r.status === 403 || r.status === 404 ? `O bot não consegue enviar em <#${canal}> (${r.status}). Dê a ele "Ver canal", "Enviar mensagens" e "Anexar arquivos" nesse canal.` : 'O Discord recusou a publicação: ' + r.status + ' ' + r.texto);
  // Para o autor: o texto pronto para copiar (com os emojis) e o PDF, para repostar onde precisar
  const copia = `✅ **${titulo}** publicado em <#${canal}>.\nTexto para copiar:\n${bloco}`.slice(0, 1990);
  const x = await comArquivos(f, 'PATCH', interno(i), { content: copia, components: [] }, [arq]);
  if (!x.ok) await patchJson(f, i, { content: `✅ **${titulo}** publicado em <#${canal}>.`, components: [], attachments: [] });
}

// Recebe a assinatura anexada ao comando: confere, e devolve a mensagem "Continuar" (com assinatura.png junto)
async function recebeAssinatura(f, i, tipo, opcoes, anexoDiscord, origem) {
  const r = await f(anexoDiscord.url); if (!r.ok) throw new Error('Não consegui baixar a imagem enviada (' + r.status + '). Tente anexar de novo.');
  const bytes = new Uint8Array(await r.arrayBuffer()), ass = validaAssinaturaPronta(bytes, origem);
  const texto = `✅ Assinatura recebida (${ass.w}×${ass.h}; tinta rgb(${ass.tinta.join(', ')})). Clique em **Continuar** para preencher o(a) **${TIPOS[tipo].nome}**.`;
  const cont = { type: 2, style: 3, label: 'Continuar', custom_id: `ato:cont:${tipo}:${opcoes}` };
  const x = await comArquivos(f, 'PATCH', interno(i), { content: texto, components: botoes(cont, B.can) }, [{ nome: 'assinatura.png', bytes, tipo: 'image/png' }]);
  if (!x.ok) throw new Error('O Discord recusou a mensagem: ' + x.status + ' ' + x.texto);
}

// Ponto de entrada: devolve a Response da interação. As partes demoradas rodam em ctx.waitUntil.
export async function trataAto(i, env, ctx, f, api, origem = '') {
  if (!podeAto(i.member, env)) return so_voce('Você não tem permissão para emitir atos. Isso é dos membros do Executivo (ou da administração).');
  const cid = String((i.data && i.data.custom_id) || ''), segue = fn => { ctx.waitUntil(fn().catch(async e => { console.error('arauto', e && e.message); await erroEfemero(f, i, (e && e.message) || 'Erro inesperado. Tente de novo.'); })); };
  if (i.type === 2) {   // /ato tipo [ia] [assinatura]
    const op = n => (i.data.options || []).find(o => o.name === n), tipo = op('tipo') && op('tipo').value, ia = op('ia') ? !!op('ia').value : true, pub = op('publico') ? !!op('publico').value : false, fmt = (op('formato') && op('formato').value) || 'p', nitro = op('nitro') ? !!op('nitro').value : false;
    if (!tipoValido(tipo)) return so_voce('Escolha o tipo do ato: ' + Object.values(TIPOS).map(t => t.nome).join(', ') + '.');
    const idAnexo = op('assinatura') && op('assinatura').value, a = idAnexo && i.data.resolved && i.data.resolved.attachments && i.data.resolved.attachments[idAnexo];
    if (!idAnexo) return json(formulario(tipo, ia, {}, pub, fmt, nitro));
    if (!a) return so_voce('Não consegui ler o arquivo da assinatura. Anexe de novo.');
    if (a.size > MAX_BYTES) return so_voce(`Esse arquivo é grande demais para ser a "assinatura pronta". Abra ${origem}/assinatura, solte a imagem lá, baixe a assinatura pronta e anexe esse arquivo.`);
    segue(() => recebeAssinatura(f, i, tipo, opcoesId(ia, pub, fmt, nitro), a, origem));
    return json({ type: 5, data: { flags: 64 } });
  }
  if (i.type === 3 && cid.startsWith('ato:cont:')) { const [, , tipo, ...r] = cid.split(':'), o = leOpcoes(r); return tipoValido(tipo) ? json(formulario(tipo, o.ia, {}, o.publico, o.formato, o.nitro)) : so_voce('Tipo de ato desconhecido.'); }
  if (i.type === 5 && cid.startsWith('ato:form:')) {   // formulário enviado (novo ou editado)
    const [, , tipo, ...rOp] = cid.split(':'), o = leOpcoes(rOp);
    if (!tipoValido(tipo)) return so_voce('Tipo de ato desconhecido. Use /ato de novo.');
    const entrada = { ementa: valorDe(i, 'ementa'), fundamento: valorDe(i, 'fundamento'), corpo: valorDe(i, 'corpo'), assinam: valorDe(i, 'assinam'), numdata: valorDe(i, 'numdata'), considerandos: valorDe(i, 'considerandos') };
    if (!limpa(entrada.corpo)) return so_voce('O texto do ato não pode ficar vazio.');
    const nd = numeroEDataManual(entrada.numdata); if (nd.erro) return so_voce('❌ ' + nd.erro + ' (campo "Nº e data"). Use Editar para corrigir; nada foi publicado.');
    segue(async () => {
      const png = anexo(i, 'assinatura.png') ? await lerAssinatura(f, i) : null;
      if (png) validaAssinaturaPronta(png, origem);
      if (anexo(i, 'rascunho.json')) entrada.extras = ((await lerRascunho(f, i)).entrada.extras) || [];   // Editar mexe no 1º bloco; os de "Mais texto" ficam
      const rasc = await montaRascunho(env, entrada, o.ia, { tipo, membro: i.member, apelido: apelidoDe(i), imagem: !!png });
      Object.assign(rasc, { publico: o.publico, formato: o.formato, nitro: o.nitro });
      await mostraPrevia(f, env, api, i, rasc, png);
    });
    return json({ type: i.message ? 6 : 5, data: i.message ? undefined : { flags: 64 } });
  }
  if (i.type === 3 && cid === 'ato:can') return json({ type: 7, data: { content: 'Cancelado. Nada foi publicado.', components: [], attachments: [] } });
  if (i.type === 3 && cid === 'ato:pub') { segue(async () => { await publica(f, env, api, i); await reabrivel(f, i); }); return json({ type: 7, data: { content: '⏳ Gerando o ato final...', components: [], attachments: [] } }); }
  if (i.type === 3 && cid === 'ato:nd') {   // botão "Nº e data": janelinha só com esses dois campos
    try {
      const rasc = await lerRascunho(f, i), m = rasc.manual || {};
      return json({ type: 9, data: { custom_id: 'ato:ndform', title: 'Número e data do ato', components: [
        campo('numero', 'Número (vazio = automático)', 1, { max: 4, valor: m.numero, ph: 'Ex.: 26' }),
        campo('data', 'Data dd/mm/aaaa (vazio = relógio do RP)', 1, { max: 10, valor: m.data ? numeroEDataTxt({ data: m.data }) : '', ph: 'Ex.: 20/12/2006' }),
      ] } });
    } catch (e) { return so_voce('❌ ' + e.message); }
  }
  if (i.type === 5 && cid === 'ato:ndform') {
    const num = limpa(valorDe(i, 'numero')), dat = limpa(valorDe(i, 'data')), m = numeroEDataManual([num, dat].filter(Boolean).join(', '));
    if (m.erro) return so_voce('❌ ' + m.erro);
    if (num && !/^\d{1,4}$/.test(num)) return so_voce('❌ O número deve conter só dígitos (ex.: 26).');
    segue(async () => { const rasc = await lerRascunho(f, i); rasc.manual = m; rasc.entrada.numdata = numeroEDataTxt(m); await mostraPrevia(f, env, api, i, rasc, rasc.assinante && rasc.assinante.imagem ? await lerAssinatura(f, i) : null); });
    return json({ type: 6 });
  }
  if (i.type === 3 && cid === 'ato:reabre') {   // depois de finalizar: a prévia volta, com tudo o que foi escrito, para corrigir
    segue(async () => { const rasc = await lerRascunho(f, i); await mostraPrevia(f, env, api, i, rasc, rasc.assinante && rasc.assinante.imagem ? await lerAssinatura(f, i) : null); });
    return json({ type: 6 });
  }
  if (i.type === 3 && cid === 'ato:mais') {   // continua o texto: o último bloco (para corrigir ou apagar) e um novo
    try {
      const rasc = await lerRascunho(f, i), ex = rasc.entrada.extras || [];
      return json({ type: 9, data: { custom_id: 'ato:maisform', title: 'Mais texto do ato', components: [
        ...(ex.length ? [campo('ultimo', `Bloco ${ex.length + 1} (o último; apague para tirar)`, 2, { max: 4000, valor: ex.at(-1) })] : []),
        campo('novo', 'Continuação (entra no fim do texto)', 2, { max: 4000, req: !ex.length, ph: 'Art. 12. ... (ou continue as linhas do texto)' })] } });
    } catch (e) { return so_voce('❌ ' + e.message); }
  }
  if (i.type === 5 && cid === 'ato:maisform') {
    const ultimo = valorDe(i, 'ultimo'), novo = limpa(valorDe(i, 'novo')), temUltimo = (i.data.components || []).some(l => (l.components || []).some(c => c.custom_id === 'ultimo'));
    segue(async () => {
      const rasc = await lerRascunho(f, i), ex = [...(rasc.entrada.extras || [])];
      if (temUltimo) { if (limpa(ultimo)) ex[ex.length - 1] = ultimo; else ex.pop(); }
      if (novo) ex.push(novo);
      const png = rasc.assinante && rasc.assinante.imagem ? await lerAssinatura(f, i) : null;
      const n = await montaRascunho(env, { ...rasc.entrada, extras: ex }, rasc.ia, { tipo: rasc.tipo || 'decreto', membro: i.member, apelido: apelidoDe(i), imagem: !!png });
      Object.assign(n, { publico: rasc.publico, formato: rasc.formato, nitro: rasc.nitro, manual: rasc.manual });
      await mostraPrevia(f, env, api, i, n, png);
    });
    return json({ type: 6 });
  }
  if (i.type === 3 && cid === 'ato:edit') {
    try { const rasc = await lerRascunho(f, i); return json(formulario(rasc.tipo || 'decreto', rasc.ia, rasc.entrada, !!rasc.publico, rasc.formato || 'p', !!rasc.nitro)); } catch (e) { return so_voce('❌ ' + e.message); }
  }
  return so_voce('Comando não reconhecido.');
}
