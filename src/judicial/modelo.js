// /atojudicial: atos administrativos da Presidência do STF (portaria, resolução, instrução normativa, ato), no modelo da
// Portaria GP nº 69/2019 (timbre "Supremo Tribunal Federal / Gabinete da Presidência"), com ementa. Regras de texto, numeração e a mensagem. Nada aqui chama o Discord.
import { extensoRP } from '../tempo.js';
import { limpa, artigosDe, temArtigos, divide, LIMITE } from '../atos/modelo.js';
import { ehDivisao } from '../projetos/modelo.js';
export { divide, LIMITE };

export const TIPOS_JUD = {
  portaria:   { nome: 'Portaria', maiusc: 'PORTARIA GP', re: 'PORTARIA(?:\\s+GP)?', arq: 'portaria_gp' },
  resolucao:  { nome: 'Resolução', maiusc: 'RESOLUÇÃO', re: 'RESOLUÇÃO', arq: 'resolucao_stf' },
  instrucao:  { nome: 'Instrução Normativa', maiusc: 'INSTRUÇÃO NORMATIVA', re: 'INSTRUÇÃO\\s+NORMATIVA', arq: 'in_stf' },
  ato:        { nome: 'Ato', maiusc: 'ATO', re: 'ATO', arq: 'ato_stf' },
};
export const tipoJudValido = t => Object.prototype.hasOwnProperty.call(TIPOS_JUD, t);
export const VIGENCIA = 'Este Ato entra em vigor na data de sua publicação.';
export const FUNDAMENTO_STF = 'no uso de suas atribuições que lhe confere o Regimento Interno';
export const EMOJIS_JUD = { brasao: { nome: 'Brasao_brasil', id: '1542621330816635042' } };

const p2 = n => String(n).padStart(2, '0');
// Como a Portaria GP nº 69/2019: "PORTARIA GP Nº 69, DE 14 DE MARÇO DE 2019"
export const tituloJud = (tipo, numero, data) => `${TIPOS_JUD[tipo].maiusc} Nº ${numero}, DE ${extensoRP(data).toUpperCase()}`;
export const arquivoJud = (tipo, numero, data) => `${TIPOS_JUD[tipo].arq}_n${p2(numero)}${p2(data.dia)}${p2(data.mes)}${data.ano}.pdf`;
export const prefixoJud = n => n < 10 ? `Art. ${n}º` : `Art. ${n}.`;
const ponto = t => /[.!?]$/.test(t) ? t : t + '.';

// O texto pode vir de dois jeitos, como nos atos reais da Presidência:
//  - com "Art. 1º": "RESOLVE:" e os artigos (CAPÍTULO/SEÇÃO opcionais); o artigo de vigência entra se faltar;
//  - texto livre (sem "Art."): a 1ª linha continua "RESOLVE, ..." e as outras viram parágrafos (ex.: "Designo para a condução do feito...").
export function corpoJud(corpo) {
  const t = limpa(corpo);
  if (temArtigos(t)) {
    const itens = []; let bloco = [];
    const fecha = () => { if (bloco.length) itens.push(...artigosDe(bloco.join('\n'), { semMarca: false })); bloco = []; };
    for (const l of t.split('\n')) { if (ehDivisao(l)) { fecha(); itens.push({ divisao: l.trim().toUpperCase() }); } else bloco.push(l); }
    fecha();
    const tem = itens.some(a => !a.divisao && /entra(m)? em vigor|vig[êe]ncia/i.test(a.texto + ' ' + a.extras.join(' ')));
    return { modo: 'artigos', artigos: tem ? itens : [...itens, { texto: VIGENCIA, extras: [] }], acrescentou: !tem };
  }
  const ps = t.split('\n').map(l => l.trim()).filter(Boolean);
  if (ps.length) ps[0] = ps[0].replace(/^\**\s*resolve\s*\**\s*[,:]?\s*/i, '');
  return { modo: 'livre', paragrafos: ps.filter(Boolean), acrescentou: false };
}
export const artigosJud = corpo => corpoJud(corpo);   // nome antigo
// "no uso de suas atribuições...": sem o "O PRESIDENTE..." que a pessoa possa ter escrito e sem pontuação no fim
export const fundamentoJud = t => (limpa(t).replace(/\s+/g, ' ').trim().replace(/^\**\s*o\s+presidente\s+do\s+supremo\s+tribunal\s+federal\s*\**\s*,?\s*/i, '').replace(/[,;:.\s]+$/, '') || FUNDAMENTO_STF);

export const assinanteJud = env => ({ tratamento: (env && env.STF_PRESIDENTE_TRATAMENTO) || 'Ministro', nome: ((env && env.STF_PRESIDENTE_NOME) || 'HUMBERTO MARTINS').toUpperCase(), cargo: 'Presidente' });

// Considerandos como no ato real: cada um termina em ";" e o último em "," (antes do RESOLVE)
export const fimConsiderando = (k, n) => k === n - 1 ? ',' : ';';

// Texto do ato no modelo da Portaria GP nº 69/2019, com a ementa (que o modelo real não tem) logo abaixo do título
export function mensagemJud({ tipo, numero, data, ementa, fundamento, considerandos = [], corpo, assinante }, emojis = {}) {
  const e = k => emojis[k] || (EMOJIS_JUD[k].id ? `<:${EMOJIS_JUD[k].nome}:${EMOJIS_JUD[k].id}>` : '⚖️');
  const l = [`${e('brasao')} **| SUPREMO TRIBUNAL FEDERAL**`, '-# Gabinete da Presidência', '',
    `**${tituloJud(tipo, numero, data)}.**`, '', `*${ponto(ementa)}*`, '',
    `**O PRESIDENTE DO SUPREMO TRIBUNAL FEDERAL**, ${fundamento},`, ''];
  considerandos.forEach((c, k) => l.push(`**CONSIDERANDO** ${c}${fimConsiderando(k, considerandos.length)}`, ''));
  if (corpo.modo === 'livre') {
    const [p1, ...resto] = corpo.paragrafos;
    l.push(`**RESOLVE**, ${p1 || ''}`.trimEnd(), '');
    for (const p of resto) l.push(p, '');
  } else {
    l.push('**RESOLVE:**', '');
    let k = 0;
    for (const a of corpo.artigos) {
      if (a.divisao) { l.push(`**${a.divisao}**`, ''); continue; }
      k++; l.push([a.texto ? `**${prefixoJud(k)}** ${a.texto}` : `**${prefixoJud(k)}**`, ...a.extras].join('\n'), '');
    }
  }
  l.push(`${assinante.tratamento} **${assinante.nome}**`, assinante.cargo);
  return l.join('\n');
}

// Números já usados no canal: títulos "PORTARIA GP Nº 3" (ou "PORTARIA N° 03") e os arquivos portaria_gp_n03...
export function numerosJud(mensagens, tipo) {
  const T = TIPOS_JUD[tipo], s = new Set(), esc = T.re;
  const reT = new RegExp('(?<![A-Za-zÀ-ú])' + esc + '\\s+N[°º.o]*\\s*(\\d+)', 'gi'), reA = new RegExp('^' + T.arq + '_n(\\d{2,3})\\d{8}\\.', 'i');
  for (const m of mensagens || []) {
    for (const x of String(m.content || '').matchAll(reT)) s.add(Number(x[1]));
    for (const a of m.attachments || []) { const x = reA.exec(a.filename || ''); if (x) s.add(Number(x[1])); }
  }
  return s;
}
// Considerandos, um por linha: tira o "CONSIDERANDO" que a pessoa escreveu e a pontuação final, mas mantém o "que" (como no ato real)
export const considerandosDe = txt => limpa(txt).split('\n').map(l => l.trim().replace(/^\**\s*considerando\s*\**\s*[:,]?\s*/i, '').replace(/[;.,\s]+$/, '')).filter(Boolean);

// Mensagem que acompanha o PDF (sem o inteiro teor), como a divulgação dos decretos: cabeçalho, título, ementa, "(EM ANEXO)",
// data e assinatura
export function divulgacaoJud({ tipo, numero, data, ementa, assinante }, emojis = {}) {
  const e = k => emojis[k] || `<:${EMOJIS_JUD[k].nome}:${EMOJIS_JUD[k].id}>`;
  return [`${e('brasao')} **| SUPREMO TRIBUNAL FEDERAL**`, '-# Gabinete da Presidência', '',
    `**${tituloJud(tipo, numero, data)}.**`, '', `*${ponto(ementa)}*`, '', '(EM ANEXO)', '',
    `*Brasília, ${extensoRP(data)}.*`, '', '🖊️ *Assinado*', `${assinante.tratamento} **${assinante.nome}**`, assinante.cargo].join('\n');
}
