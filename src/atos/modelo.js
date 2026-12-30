// Regras do ato (decreto, e depois portaria): texto, numeração, data e fórmula final. Nada aqui chama o Discord nem a IA.
import { extensoRP } from '../tempo.js';
import { EMOJIS_ATOS } from '../config.js';

// Tipos de ato do Executivo. `estilo`: "artigos" (Art. 1º, 2º... com preâmbulo "O/A <AUTORIDADE>, ... decreta/resolve:") ou
// "paragrafos" (texto corrido, para mensagem e ofício). `fecho`: "republica" (Brasília, data; Nº da Independência e Nº da República) ou "simples".
// `seq`: série de numeração (decreto e portaria dividem a mesma; os demais têm a sua). `presidente`: assina o Presidente por padrão.
export const TIPOS = {
  decreto:   { nome: 'Decreto', maiusc: 'DECRETO', demo: 'Este Decreto', verbo: 'decreta', estilo: 'artigos', fecho: 'republica', autoridade: 'O PRESIDENTE DA REPÚBLICA', presidente: true, seq: 'atos', arq: 'decreto' },
  portaria:  { nome: 'Portaria', maiusc: 'PORTARIA', demo: 'Esta Portaria', verbo: 'resolve', estilo: 'artigos', fecho: 'simples', autoridade: null, presidente: false, seq: 'atos', arq: 'portaria' },
  mensagem:  { nome: 'Mensagem', maiusc: 'MENSAGEM', demo: 'Esta Mensagem', verbo: null, estilo: 'paragrafos', fecho: 'republica', autoridade: null, presidente: true, seq: 'mensagem', arq: 'mensagem' },
  oficio:    { nome: 'Ofício', maiusc: 'OFÍCIO', demo: 'Este Ofício', verbo: null, estilo: 'paragrafos', fecho: 'simples', autoridade: null, presidente: false, seq: 'oficio', arq: 'oficio' },
  instrucao: { nome: 'Instrução Normativa', maiusc: 'INSTRUÇÃO NORMATIVA', demo: 'Esta Instrução Normativa', verbo: 'resolve', estilo: 'artigos', fecho: 'simples', autoridade: null, presidente: false, seq: 'instrucao', arq: 'instrucao' },
};
export const tipoValido = t => Object.prototype.hasOwnProperty.call(TIPOS, t);

// Ano da Independência (1822) e da República (1889) contados como no modelo: 2006 → 185º e 118º
export const independencia = ano => ano - 1821;
export const republica = ano => ano - 1888;

const p2 = n => String(n).padStart(2, '0');
export const numeroTxt = n => p2(n);
export const tituloAto = (tipo, numero, data) => `${TIPOS[tipo].maiusc} N° ${numeroTxt(numero)}, DE ${extensoRP(data).toUpperCase()}.`;
export const fechoAto = (data, tipo = 'decreto') => TIPOS[tipo].fecho === 'republica' ? `Brasília, ${extensoRP(data)}; ${independencia(data.ano)}º da Independência e ${republica(data.ano)}º da República.` : `Brasília, ${extensoRP(data)}.`;
// decreto_n + número (2 dígitos) + data sem barras, como nos arquivos do jogo: decreto_n2510032006.pdf
export const nomeArquivo = (tipo, numero, data) => `${TIPOS[tipo].arq}_n${numeroTxt(numero)}${p2(data.dia)}${p2(data.mes)}${data.ano}.pdf`;

// Limpa o texto digitado: espaços, quebras e caracteres de controle
export const limpa = t => String(t ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u200b\u00ad]/g, '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
const uma = t => limpa(t).replace(/\s*\n\s*/g, ' ');

// Frase do preâmbulo depois de "O PRESIDENTE DA REPÚBLICA,": termina sempre em "decreta:" ou "resolve:"
export function fundamento(txt, tipo = 'decreto') {
  if (TIPOS[tipo].estilo === 'paragrafos') return uma(txt);   // mensagem/ofício: texto livre (ex.: "Senhores Membros da Assembleia Nacional,")
  let f = uma(txt).replace(/^o\s+presidente\s+da\s+rep[uú]blica\s*,?\s*/i, '');
  if (!f) return `no uso de suas atribuições, ${TIPOS[tipo].verbo}:`;
  f = f.replace(/[\s.;,]+$/, '');
  if (/:$/.test(f)) return f;
  if (/(decreta|resolve)$/i.test(f)) return f + ':';
  return f + ', ' + TIPOS[tipo].verbo + ':';
}

// Autoridade do preâmbulo: "O PRESIDENTE DA REPÚBLICA", "A MINISTRA DE ESTADO DA EDUCAÇÃO"... (gênero pela 1ª palavra do cargo)
export function autoridadeDe(tipo, cargo) {
  const c = uma(cargo);
  if (c) return (/^\S*a$/i.test(c.split(/\s+/)[0]) ? 'A ' : 'O ') + c.toUpperCase();
  return TIPOS[tipo].autoridade;
}

// Corpo → lista de artigos. Se o jogador já escreveu "Art. 1º ...", respeita; senão, o texto inteiro vira o Art. 1º.
// Parágrafos (§), incisos e alíneas que vierem em linhas próprias ficam como linhas do mesmo artigo.
const RE_ART = /^art(?:igo)?\.?\s*(\d+)\s*[º°o.\-–—:]*\s*(.*)$/i;
const RE_DENTRO = /^(§|par[áa]grafo\s+[úu]nico|[IVXLC]+\s*[-–—.)]|[a-z]\)|\d+\s*[-–—.)]|[-–—•*])/i;   // §, parágrafo único, inciso, alínea, item
export const temArtigos = corpo => limpa(corpo).split('\n').some(l => RE_ART.test(l.trim()));
// Texto com "Art. 1º": linha sem marca continua o artigo anterior. Texto sem nenhum "Art.": cada linha comum é um artigo novo
// (numerado na ordem), e §, incisos e alíneas ficam no artigo de cima.
export function artigosDe(corpo, { semMarca = !temArtigos(corpo) } = {}) {
  const linhas = limpa(corpo).split('\n').map(l => l.trim()).filter(Boolean);
  const arts = [];
  for (const l of linhas) {
    const m = RE_ART.exec(l);
    if (m) arts.push({ texto: m[2].trim(), extras: [] });
    else if (arts.length && RE_DENTRO.test(l)) arts[arts.length - 1].extras.push(l.replace(/^[-•*]\s*/, ''));
    else if (arts.length && !semMarca) arts[arts.length - 1].texto += ' ' + l;
    else arts.push({ texto: l, extras: [] });
  }
  return arts.filter(a => a.texto || a.extras.length);
}

// Mensagem e ofício: cada linha do texto é um parágrafo
export const paragrafosDe = corpo => limpa(corpo).split('\n').map(l => l.trim()).filter(Boolean).map(texto => ({ texto, extras: [] }));
export const itensDe = (corpo, tipo) => TIPOS[tipo].estilo === 'artigos' ? artigosDe(corpo) : paragrafosDe(corpo);

// Garante o artigo de vigência no fim (todo decreto do modelo tem)
export function comVigencia(artigos, tipo = 'decreto') {
  if (TIPOS[tipo].estilo !== 'artigos') return { artigos, acrescentou: false };
  if (artigos.some(a => /entra(m)? em vigor|vig[êe]ncia/i.test(a.texto + ' ' + a.extras.join(' ')))) return { artigos, acrescentou: false };
  return { artigos: [...artigos, { texto: `${TIPOS[tipo].demo} entra em vigor na data de sua publicação.`, extras: [] }], acrescentou: true };
}

// Prefixo do artigo: "Art. 1°" até o 9; "Art. 10." do 10 em diante
export const prefixoArt = n => n < 10 ? `Art. ${n}°` : `Art. ${n}.`;

// Referenda: uma pessoa por linha, "Nome - Cargo" (ou "Nome, Cargo" / "Nome — Cargo")
export function referendas(txt) {
  return limpa(txt).split('\n').map(l => l.trim()).filter(Boolean).map(l => { const m = /^(.+?)\s*(?:\s[-–—]\s|,\s)\s*(.+)$/.exec(l); return m ? { nome: m[1].trim().toUpperCase(), cargo: m[2].trim() } : { nome: l.toUpperCase(), cargo: '' }; });
}

// Campo "Quem assina e referenda": 1ª linha = quem assina ("Nome - Cargo"); linhas com "Referenda:" (ou as seguintes) = referendas.
// Se só houver linhas "Referenda: ...", quem assina é o padrão do tipo.
export function assinantesDe(txt) {
  const linhas = limpa(txt).split('\n').map(l => l.trim()).filter(Boolean); let assina = null; const ref = [];
  for (const l of linhas) {
    const m = /^referend(?:a|ado por)\s*[:\-–—]\s*(.+)$/i.exec(l);
    if (m) ref.push(m[1]); else if (!assina) assina = l; else ref.push(l);
  }
  const um = referendas(assina || '')[0] || null;
  return { assina: um, referendas: referendas(ref.join('\n')) };
}

// Próximo número da série do tipo: a maior numeração já publicada (arquivos tipo_nNNDDMMAAAA e títulos "TIPO N° NN") mais um.
// Decreto e portaria dividem a série; mensagem, ofício e instrução normativa têm a sua.
// `mensagens` = lista do Discord; `minimo` = último número já usado, vindo da configuração (vale se o canal não tiver nenhum).
const daSerie = tipo => Object.values(TIPOS).filter(t => t.seq === TIPOS[tipo].seq);
export function proximoNumero(mensagens, minimo = 0, tipo = 'decreto') { const s = numerosDe(mensagens, tipo); return Math.max(Number(minimo) || 0, ...s) + 1; }

// Número e/ou data digitados à mão: "26", "20/12/2006", "26, 20/12/2006", "nº 26 de 20 de dezembro de 2006"...
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const semAcento = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function dataValida(ano, mes, dia) { const d = new Date(Date.UTC(ano, mes - 1, dia)); return ano >= 1900 && ano <= 2100 && d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia; }
// Devolve { numero?, data?, erro? }. Vazio = tudo automático.
export function numeroEDataManual(txt) {
  let t = limpa(txt); if (!t) return {};
  const r = {};
  let m = /(\d{1,2})\s*[\/.\-]\s*(\d{1,2})\s*[\/.\-]\s*(\d{4})/.exec(t);
  if (m) { r.data = { dia: +m[1], mes: +m[2], ano: +m[3] }; t = t.replace(m[0], ' '); }
  else {
    m = new RegExp('(\\d{1,2})\\s*(?:º|°|o)?\\s*de\\s+(' + MESES.map(semAcento).join('|') + ')\\s+de\\s+(\\d{4})', 'i').exec(semAcento(t));
    if (m) { r.data = { dia: +m[1], mes: MESES.map(semAcento).indexOf(m[2]) + 1, ano: +m[3] }; t = (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)); }
  }
  if (r.data && !dataValida(r.data.ano, r.data.mes, r.data.dia)) return { erro: `A data ${String(r.data.dia).padStart(2, '0')}/${String(r.data.mes).padStart(2, '0')}/${r.data.ano} não existe. Use o formato dd/mm/aaaa.` };
  const n = /\d+/.exec(t.replace(/^[^\d]*?(n[º°o.]*|numero|número)\s*/i, ''));
  if (n) { r.numero = parseInt(n[0], 10); if (!(r.numero >= 1 && r.numero <= 9999)) return { erro: 'O número do decreto precisa estar entre 1 e 9999.' }; }
  else if (!r.data) return { erro: 'Não entendi o número/data. Exemplos: "26", "20/12/2006" ou "26, 20/12/2006".' };
  return r;
}
export const numeroEDataTxt = m => [m && m.numero ? String(m.numero) : '', m && m.data ? `${String(m.data.dia).padStart(2, '0')}/${String(m.data.mes).padStart(2, '0')}/${m.data.ano}` : ''].filter(Boolean).join(', ');
export const numerosDe = (mensagens, tipo = 'decreto') => {
  const g = daSerie(tipo), arq = g.map(t => t.arq).join('|'), tit = g.map(t => t.maiusc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), re1 = new RegExp('^(?:' + arq + ')_n(\\d{2,})(\\d{8})\\.', 'i'), re2 = new RegExp('(?:' + tit + ')\\s+N[°º]\\s*(\\d+)', 'i'), s = new Set();
  const re3 = new RegExp('(?:' + tit + ')\\s+(\\d{1,4})\\/\\d{4}', 'i');   // "PORTARIA 019/2005" (divulgação dos ministérios e da PCM)
  for (const m of mensagens || []) { for (const a of m.attachments || []) { const x = re1.exec(a.filename || ''); if (x) s.add(parseInt(x[1], 10)); } const t = re2.exec(m.content || '') || re3.exec(m.content || ''); if (t) s.add(parseInt(t[1], 10)); }
  return s;
};

// ---- Texto de divulgação no Discord (vai no canal com o PDF e volta para o autor, pronto para copiar) ----
// Órgão que emite, pelo cargo de quem assina: Presidência da República, Presidência do Conselho de Ministros ou o ministério.
const tiraAcento = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function orgaoDe(cargo) {
  const c = limpa(cargo).replace(/\s+/g, ' '), s = tiraAcento(c);
  if (!c || /presidente da republica/.test(s)) return { tipo: 'presidencia', nome: 'PRESIDÊNCIA DA REPÚBLICA' };
  if (/presidente do conselho de ministros|^pcm$|primeir[oa][ -]ministr/.test(s)) return { tipo: 'pcm', nome: 'PRESIDÊNCIA DO CONSELHO DE MINISTROS' };
  const m = /^ministr[oa]\s+(?:de\s+estado\s+)?(.+)$/i.exec(c);
  if (m) return { tipo: 'ministerio', nome: ('MINISTÉRIO ' + m[1]).toUpperCase() };
  return { tipo: 'orgao', nome: c.toUpperCase() };
}
// Título no padrão de cada órgão: a Presidência usa "DECRETO N° 25, DE 10 DE MARÇO DE 2006"; os demais, "DECRETO 018/2005"
export const tituloDivulgacao = (tipo, numero, data, orgao) => orgao.tipo === 'presidencia'
  ? `${TIPOS[tipo].maiusc} N° ${numeroTxt(numero)}, DE ${extensoRP(data).toUpperCase()}`
  : `${TIPOS[tipo].maiusc} ${String(numero).padStart(3, '0')}/${data.ano}`;
export function divulgacao({ tipo, numero, data, ementa, assinante }) {
  const org = orgaoDe(assinante && assinante.cargo), E = EMOJIS_ATOS;
  const icone = org.tipo === 'presidencia' ? E.PRESIDENCIA : org.tipo === 'pcm' ? E.PCM : E.ORGAO;
  const em = String(ementa || '').replace(/\s+/g, ' ').trim();
  return [
    `${E.BRASAO} **| REPÚBLICA FEDERAL DO BRASIL**`,
    `${icone} **| ${org.nome}**`,
    `${E.CONSTITUICAO} **| ${tituloDivulgacao(tipo, numero, data, org)}**`,
    '',
    `*${em}*`,
    '',
    '(EM ANEXO)',
    '',
    `*Brasília, ${extensoRP(data)}.*`,
    '',
    '🖊️ *Assinado*',
    `**${String((assinante && assinante.nome) || '').toUpperCase()}**`,
    ...(assinante && assinante.cargo ? [assinante.cargo] : []),
  ].join('\n');
}

// ---- Preâmbulo, considerandos e texto completo em mensagem ----
// Fundamento padrão de cada órgão, quando quem assina deixa em branco (modelos do servidor)
export const FUNDAMENTO_PADRAO = {
  presidencia: 'no uso da atribuição que lhe confere o art. 93 da Constituição da República Federal do Brasil',
  pcm: 'no exercício das atribuições previstas nos arts. 85, 102 e 107, inciso III, da Constituição da República Federal do Brasil',
  ministerio: 'no exercício das atribuições de direção ministerial previstas no art. 102, § 1º, da Constituição da República Federal do Brasil',
  orgao: 'no uso de suas atribuições',
};
// Quem fala no preâmbulo: "O PRESIDENTE DA REPÚBLICA", "O GOVERNO FEDERAL, por seu Presidente do Conselho de Ministros", "A MINISTRA DE ESTADO DA ...".
export function autoridadeAto(tipo, cargo) {
  const org = orgaoDe(cargo);
  if (org.tipo === 'pcm') return { neg: 'O GOVERNO FEDERAL', meio: ', por seu Presidente do Conselho de Ministros, ' };
  let aut = autoridadeDe(tipo, cargo);
  if (!aut) return null;
  if (org.tipo === 'ministerio') aut = aut.replace(/^(\S+\s+MINISTR[OA])\s+(?!DE ESTADO)/, '$1 DE ESTADO ');
  return { neg: aut, meio: ', ' };
}
// Fundamento sem o verbo final ("decreta:"/"resolve:"), para ir antes dos considerandos
export const semVerbo = f => String(f || '').replace(/[\s,;]*(decreta|resolve)\s*:?\s*$/i, '').trim();
// Considerandos digitados: um por linha; tira "CONSIDERANDO (que)" do começo e a pontuação do fim
export const considerandosDe = txt => limpa(txt).split('\n').map(l => l.trim().replace(/^considerando\s*(?:que\s+)?[:,]?\s*/i, '').replace(/[;.,\s]+$/, '')).filter(Boolean);

const p3 = n => String(n).padStart(3, '0');
const prefixoMsg = n => n < 10 ? `Art. ${n}º` : `Art. ${n}.`;
// Texto completo do ato para colar no Discord, no modelo do servidor
export function mensagemAto({ tipo, numero, data, ementa, fundamento, considerandos = [], artigos, assinante, referendas: refs = [] }) {
  const T = TIPOS[tipo], org = orgaoDe(assinante && assinante.cargo), E = EMOJIS_ATOS;
  const icone = org.tipo === 'presidencia' ? E.PRESIDENCIA : org.tipo === 'pcm' ? E.PCM : E.ORGAO;
  const l3 = org.tipo === 'ministerio' || org.tipo === 'orgao' ? '📄' : E.CONSTITUICAO;
  const linhas = [`${E.BRASAO} **| REPÚBLICA FEDERAL DO BRASIL**`, `${icone} **| ${org.nome}**`, `${l3} **| ${T.maiusc} Nº ${p3(numero)}/${data.ano}**`, '', `*${String(ementa || '').replace(/\s+/g, ' ').trim()}*`, ''];
  if (T.estilo === 'artigos') {
    const aut = autoridadeAto(tipo, assinante && assinante.cargo) || { neg: T.autoridade || '', meio: ', ' };
    const fund = semVerbo(fundamento) || FUNDAMENTO_PADRAO[org.tipo];
    linhas.push(`**${aut.neg}**${aut.meio}${fund},`, '');
    considerandos.forEach(c => linhas.push(`**CONSIDERANDO** ${c};`, ''));
    linhas.push(`**${T.verbo.toUpperCase()}:**`, '');
    artigos.forEach((a, k) => { linhas.push([a.texto ? `**${prefixoMsg(k + 1)}** ${a.texto}` : `**${prefixoMsg(k + 1)}**`, ...a.extras].join('\n'), ''); });
  } else {
    if (fundamento) linhas.push(fundamento, '');
    artigos.forEach(a => linhas.push([a.texto, ...a.extras].filter(Boolean).join('\n'), ''));
  }
  linhas.push(`*Brasília, ${extensoRP(data)}.*`);
  for (const p of [assinante, ...refs].filter(Boolean)) linhas.push('', '🖊️ *Assinado*', `**${String(p.nome || '').toUpperCase()}**`, ...(p.cargo ? [p.cargo] : []));
  return linhas.join('\n');
}

// Divide o texto em partes de até `limite` caracteres, sem cortar no meio de um parágrafo (se der) nem de uma palavra.
// Discord: 2.000 caracteres por mensagem sem Nitro; 4.000 com Nitro.
export function divide(texto, limite = 2000) {
  const partes = []; let cur = '';
  const poe = bloco => { if (!cur) cur = bloco; else if ((cur + '\n\n' + bloco).length <= limite) cur += '\n\n' + bloco; else { partes.push(cur); cur = bloco; } };
  for (const par of String(texto).split(/\n{2,}/)) {
    if (par.length <= limite) { poe(par); continue; }
    for (const linha of par.split('\n')) {
      if (linha.length <= limite) { if (cur && (cur + '\n' + linha).length <= limite && !cur.endsWith('\n\n')) cur += '\n' + linha; else poe(linha); continue; }
      let resto = linha;
      while (resto.length > limite) { let k = resto.lastIndexOf(' ', limite); if (k < limite * 0.5) k = limite; poe(resto.slice(0, k).trim()); resto = resto.slice(k).trim(); }
      if (resto) poe(resto);
    }
  }
  if (cur) partes.push(cur);
  return partes;
}
export const LIMITE = nitro => nitro ? 4000 : 2000;
