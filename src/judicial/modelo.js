// /atojudicial: atos administrativos da Presidência do STF (portaria, resolução, instrução normativa, ato), no modelo do
// Diário da Justiça Eletrônico usado no servidor. Regras de texto, numeração e a mensagem. Nada aqui chama o Discord.
import { extensoRP } from '../tempo.js';
import { limpa, artigosDe, temArtigos, considerandosDe, divide, LIMITE } from '../atos/modelo.js';
import { ehDivisao } from '../projetos/modelo.js';
export { divide, LIMITE };

export const TIPOS_JUD = {
  portaria:   { nome: 'Portaria', maiusc: 'PORTARIA', arq: 'portaria_stf' },
  resolucao:  { nome: 'Resolução', maiusc: 'RESOLUÇÃO', arq: 'resolucao_stf' },
  instrucao:  { nome: 'Instrução Normativa', maiusc: 'INSTRUÇÃO NORMATIVA', arq: 'in_stf' },
  ato:        { nome: 'Ato', maiusc: 'ATO', arq: 'ato_stf' },
};
export const tipoJudValido = t => Object.prototype.hasOwnProperty.call(TIPOS_JUD, t);
export const VIGENCIA = 'Este Ato entra em vigor na data de sua publicação.';
export const FUNDAMENTO_STF = 'no uso das atribuições que lhe são conferidas pelo Regimento Interno da Corte';
export const EMOJIS_JUD = { brasao: { nome: 'Brasao_brasil', id: '1542621330816635042' }, stf: { nome: 'stf', id: '' } };

const p2 = n => String(n).padStart(2, '0');
export const tituloJud = (tipo, numero, data) => `${TIPOS_JUD[tipo].maiusc} N° ${p2(numero)}, DE ${extensoRP(data).toUpperCase()}`;
export const arquivoJud = (tipo, numero, data) => `${TIPOS_JUD[tipo].arq}_n${p2(numero)}${p2(data.dia)}${p2(data.mes)}${data.ano}.pdf`;
export const prefixoJud = n => n < 10 ? `Art. ${n}º` : `Art. ${n}.`;
const ponto = t => /[.!?]$/.test(t) ? t : t + '.';

// Artigos (com CAPÍTULO/SEÇÃO opcionais) e o artigo de vigência no fim, se faltar
export function artigosJud(corpo) {
  const itens = [], semMarca = !temArtigos(corpo); let bloco = [];
  const fecha = () => { if (bloco.length) itens.push(...artigosDe(bloco.join('\n'), { semMarca })); bloco = []; };
  for (const l of limpa(corpo).split('\n')) { if (ehDivisao(l)) { fecha(); itens.push({ divisao: l.trim().toUpperCase() }); } else bloco.push(l); }
  fecha();
  const tem = itens.some(a => !a.divisao && /entra(m)? em vigor|vig[êe]ncia/i.test(a.texto + ' ' + a.extras.join(' ')));
  return { artigos: tem ? itens : [...itens, { texto: VIGENCIA, extras: [] }], acrescentou: !tem };
}
// "no uso das atribuições...": sem o "O PRESIDENTE..." que a pessoa possa ter escrito e sem pontuação no fim
export const fundamentoJud = t => (limpa(t).replace(/\s+/g, ' ').trim().replace(/^\**\s*o\s+presidente\s+do\s+supremo\s+tribunal\s+federal\s*\**\s*,?\s*/i, '').replace(/[,;:.\s]+$/, '') || FUNDAMENTO_STF);

export const assinanteJud = env => ({ tratamento: (env && env.STF_PRESIDENTE_TRATAMENTO) || 'Ministro', nome: ((env && env.STF_PRESIDENTE_NOME) || 'HUMBERTO MARTINS').toUpperCase(), cargo: 'Presidente do Supremo Tribunal Federal' });

// Texto do ato no modelo do Diário da Justiça Eletrônico (o mesmo da Portaria nº 03/2006)
export function mensagemJud({ tipo, numero, data, ementa, fundamento, considerandos = [], artigos, assinante }, emojis = {}) {
  const e = k => emojis[k] || (EMOJIS_JUD[k].id ? `<:${EMOJIS_JUD[k].nome}:${EMOJIS_JUD[k].id}>` : '⚖️');
  const l = [`${e('brasao')} **| REPÚBLICA FEDERAL DO BRASIL**`, `${e('stf')} **| SUPREMO TRIBUNAL FEDERAL**`, '', '```Diário da Justiça Eletrônico```', '', '',
    `**${tituloJud(tipo, numero, data)}.**`, '', `*${ponto(ementa)}*`, '',
    `**O PRESIDENTE DO SUPREMO TRIBUNAL FEDERAL**, ${fundamento}${considerandos.length ? ';' : ','}`, ''];
  for (const c of considerandos) l.push(`CONSIDERANDO ${c};`, '');
  l.push('**RESOLVE:**', '');
  let k = 0;
  for (const a of artigos) {
    if (a.divisao) { l.push(`**${a.divisao}**`, ''); continue; }
    k++; l.push([a.texto ? `**${prefixoJud(k)}** ${a.texto}` : `**${prefixoJud(k)}**`, ...a.extras].join('\n'), '');
  }
  l.push('**Publique-se. Registre-se. Cumpra-se.**', '', `Brasília, ${extensoRP(data)}.`, '', `**${assinante.tratamento} ${assinante.nome}**`, assinante.cargo, '', '*(Assinado e datado eletronicamente)*');
  return l.join('\n');
}

// Números já usados no canal: títulos "PORTARIA N° 03" e arquivos portaria_stf_n03...
export function numerosJud(mensagens, tipo) {
  const T = TIPOS_JUD[tipo], s = new Set(), esc = T.maiusc.replace(/\s+/g, '\\s+');
  const reT = new RegExp('(?<![A-Za-zÀ-ú])' + esc + '\\s+N[°º.o]*\\s*(\\d+)', 'gi'), reA = new RegExp('^' + T.arq + '_n(\\d{2,3})\\d{8}\\.', 'i');
  for (const m of mensagens || []) {
    for (const x of String(m.content || '').matchAll(reT)) s.add(Number(x[1]));
    for (const a of m.attachments || []) { const x = reA.exec(a.filename || ''); if (x) s.add(Number(x[1])); }
  }
  return s;
}
export { considerandosDe };
