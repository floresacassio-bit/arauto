// Projetos do Legislativo (/projeto): projeto de lei, de lei complementar e proposta de emenda à Constituição.
// Regras de texto, numeração e o texto em mensagem no modelo da Assembleia. Nada aqui chama o Discord.
import { extensoRP } from '../tempo.js';
import { limpa, artigosDe, divide, LIMITE } from '../atos/modelo.js';
export { divide, LIMITE };

export const EMOJI_ASSEMBLEIA = '<:assembleia:1553844991690805419>';
// verbo: fórmula antes dos artigos; demo: nome no artigo de vigência; arq: prefixo do arquivo; re: como achar o número no canal
export const TIPOS_PROJ = {
  pl:  { nome: 'Projeto de Lei', maiusc: 'PROJETO DE LEI', verbo: 'A ASSEMBLEIA NACIONAL decreta:', demo: 'Esta lei', vig: 'Esta lei entra em vigor na data de sua publicação.', arq: 'pl' },
  plp: { nome: 'Projeto de Lei Complementar', maiusc: 'PROJETO DE LEI COMPLEMENTAR', verbo: 'A ASSEMBLEIA NACIONAL decreta:', demo: 'Esta lei complementar', vig: 'Esta lei complementar entra em vigor na data de sua publicação.', arq: 'plp' },
  pec: { nome: 'Proposta de Emenda à Constituição', maiusc: 'PROPOSTA DE EMENDA À CONSTITUIÇÃO', verbo: 'A ASSEMBLEIA NACIONAL promulga a seguinte Emenda ao texto constitucional:', demo: 'Esta Emenda Constitucional', vig: 'Esta Emenda Constitucional entra em vigor na data de sua publicação.', arq: 'pec' },
};
export const tipoProjValido = t => Object.prototype.hasOwnProperty.call(TIPOS_PROJ, t);

const p3 = n => String(n).padStart(3, '0'), p2 = n => String(n).padStart(2, '0');
export const tituloProjeto = (tipo, numero, data) => `${TIPOS_PROJ[tipo].maiusc} N° ${p3(numero)}, DE ${extensoRP(data).toUpperCase()}`;
export const arquivoProjeto = (tipo, numero, data) => `${TIPOS_PROJ[tipo].arq}_n${p3(numero)}${p2(data.dia)}${p2(data.mes)}${data.ano}.pdf`;

// Autores: uma pessoa por linha, "Nome - PARTIDO/UF" (ou "Nome — PARTIDO / UF"). "Deputada" no começo deixa no feminino.
export function autoresDe(txt, padrao = '') {
  const linhas = limpa(txt || padrao).split('\n').map(l => l.trim()).filter(Boolean);
  return linhas.map(l => {
    let fem = /^deputada\b/i.test(l); l = l.replace(/^deputad[oa]\s*(\(a\))?\s*/i, '');
    const m = /^(.+?)\s*(?:\s[-–—]\s|,\s)\s*([A-Za-zÀ-ú]+)\s*\/\s*([A-Za-z]{2})\s*$/.exec(l);
    return m ? { nome: m[1].trim(), partido: m[2].toUpperCase(), uf: m[3].toUpperCase(), fem } : { nome: l, partido: '', uf: '', fem };
  });
}
const titulo = a => a.fem ? 'Deputada' : 'Deputado';
export const autoriaTxt = a => `${titulo(a)} ${a.nome}${a.partido || a.uf ? ' — ' + [a.partido, a.uf].filter(Boolean).join(' / ') : ''}`;
export const cargoAutor = a => `${a.fem ? 'Deputada Federal' : 'Deputado Federal'}${a.uf ? ' — ' + a.uf : ''}`;

// Artigos do texto + artigo de vigência no fim, se faltar
export function artigosProjeto(corpo, tipo) {
  const arts = artigosDe(corpo);
  const temVig = arts.some(a => /entra(m)? em vigor|vig[êe]ncia/i.test(a.texto + ' ' + a.extras.join(' ')));
  return { artigos: temVig ? arts : [...arts, { texto: TIPOS_PROJ[tipo].vig, extras: [] }], acrescentou: !temVig };
}
export const paragrafosJustificativa = txt => limpa(txt).split(/\n+/).map(l => l.trim()).filter(Boolean);

// Próximo número do tipo pelo que já está no canal (títulos "PROJETO DE LEI N° 007" e arquivos pl_n007...)
export function numerosProjeto(mensagens, tipo) {
  const T = TIPOS_PROJ[tipo], s = new Set();
  const reT = new RegExp(T.maiusc.replace(/ /g, '\\s+') + '\\s+N[°º]\\s*(\\d+)', 'i'), reA = new RegExp('^' + T.arq + '_n(\\d{3})\\d{8}\\.', 'i');
  for (const m of mensagens || []) {
    const t = String(m.content || '');
    for (const x of t.matchAll(new RegExp(reT.source, 'gi'))) { if (tipo === 'pl' && /COMPLEMENTAR/i.test(t.slice(x.index, x.index + 40))) continue; s.add(parseInt(x[1], 10)); }
    for (const a of m.attachments || []) { const x = reA.exec(a.filename || ''); if (x) s.add(parseInt(x[1], 10)); }
  }
  return s;
}

const prefixo = n => n < 10 ? `Art. ${n}º` : `Art. ${n}.`;
// Texto do projeto em mensagem, no modelo da Assembleia
export function mensagemProjeto({ tipo, numero, data, ementa, autores, artigos, justificativa = [] }) {
  const T = TIPOS_PROJ[tipo], a0 = autores[0];
  const l = [`${EMOJI_ASSEMBLEIA} **| ASSEMBLEIA NACIONAL**`, `-# Gabinete d${a0.fem ? 'a Deputada' : 'o Deputado'} ${a0.nome}`, '',
    `**${tituloProjeto(tipo, numero, data)}**`, `-# ${String(ementa).replace(/\s+/g, ' ').trim()}`, '',
    `**Autoria:** ${autores.map(autoriaTxt).join('; ')}`, '', T.verbo, ''];
  artigos.forEach((a, k) => { l.push(a.texto ? `**${prefixo(k + 1)}** ${a.texto}` : `**${prefixo(k + 1)}**`, ''); a.extras.forEach(e => l.push(e.replace(/^§\s*(\d+)\s*[º°o]?\s*/, '§$1º '), '')); });
  if (justificativa.length) { l.push('---', '', '**JUSTIFICATIVA**', ''); justificativa.forEach(p => l.push(p, '')); }
  l.push(`Sala das Sessões, ${extensoRP(data)}.`);
  for (const a of autores) l.push('', '🖊️ ***Assinado***', `*${a.nome.toUpperCase()}*`, cargoAutor(a));
  return l.join('\n');
}
