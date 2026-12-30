// Projetos do Legislativo (/projeto): projeto de lei, de lei complementar e proposta de emenda à Constituição.
// Regras de texto, numeração e o texto em mensagem no modelo da Assembleia. Nada aqui chama o Discord.
import { extensoRP } from '../tempo.js';
import { limpa, artigosDe, temArtigos, divide, LIMITE } from '../atos/modelo.js';
export { divide, LIMITE };

export const EMOJI_ASSEMBLEIA = '<:assembleia:1553844991690805419>', EMOJI_BRASAO_RFB = '<:Braso_Armas_Brasil:1542620191136026634>';
// "Deputado Federal pelo Paraná": a preposição certa de cada UF
const UFS = { AC: 'pelo Acre', AL: 'por Alagoas', AP: 'pelo Amapá', AM: 'pelo Amazonas', BA: 'pela Bahia', CE: 'pelo Ceará', DF: 'pelo Distrito Federal', ES: 'pelo Espírito Santo', GO: 'por Goiás', MA: 'pelo Maranhão', MT: 'por Mato Grosso', MS: 'por Mato Grosso do Sul', MG: 'por Minas Gerais', PA: 'pelo Pará', PB: 'pela Paraíba', PR: 'pelo Paraná', PE: 'por Pernambuco', PI: 'pelo Piauí', RJ: 'pelo Rio de Janeiro', RN: 'pelo Rio Grande do Norte', RS: 'pelo Rio Grande do Sul', RO: 'por Rondônia', RR: 'por Roraima', SC: 'por Santa Catarina', SP: 'por São Paulo', SE: 'por Sergipe', TO: 'pelo Tocantins' };
export const deputadoPor = a => `${a.fem ? 'Deputada' : 'Deputado'} Federal${UFS[a.uf] ? ' ' + UFS[a.uf] : a.uf ? ' — ' + a.uf : ''}`;
// verbo: fórmula antes dos artigos; demo: nome no artigo de vigência; arq: prefixo do arquivo; re: como achar o número no canal
export const TIPOS_PROJ = {
  pl:  { nome: 'Projeto de Lei', maiusc: 'PROJETO DE LEI', verbo: 'A ASSEMBLEIA NACIONAL decreta:', demo: 'Esta lei', vig: 'Esta lei entra em vigor na data de sua publicação.', arq: 'pl' },
  plp: { nome: 'Projeto de Lei Complementar', maiusc: 'PROJETO DE LEI COMPLEMENTAR', verbo: 'A ASSEMBLEIA NACIONAL decreta:', demo: 'Esta lei complementar', vig: 'Esta lei complementar entra em vigor na data de sua publicação.', arq: 'plp' },
  pec: { nome: 'Proposta de Emenda à Constituição', maiusc: 'PROPOSTA DE EMENDA À CONSTITUIÇÃO', verbo: 'A ASSEMBLEIA NACIONAL promulga a seguinte Emenda ao texto constitucional:', demo: 'Esta Emenda Constitucional', vig: 'Esta Emenda Constitucional entra em vigor na data de sua publicação.', arq: 'pec' },
};
export const tipoProjValido = t => Object.prototype.hasOwnProperty.call(TIPOS_PROJ, t);

const p3 = n => String(n).padStart(3, '0'), p2 = n => String(n).padStart(2, '0');
export const tituloProjeto = (tipo, numero, data) => `${TIPOS_PROJ[tipo].maiusc} N° ${p3(numero)}, DE ${extensoRP(data).toUpperCase()}`;
// Arquivo como no modelo da Assembleia: pl007_2006_serraglio.pdf (tipo, número, ano e o último sobrenome do 1º autor)
const slug = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').pop() || 'autor';
export const arquivoProjeto = (tipo, numero, data, autores = []) => `${TIPOS_PROJ[tipo].arq}${p3(numero)}_${data.ano}_${slug(autores[0] && autores[0].nome)}.pdf`;
// Título do PDF (só o ano, como no modelo) e a linha "(Do Sr. FULANO)"
export const tituloPdf = (tipo, numero, data) => `${TIPOS_PROJ[tipo].maiusc} Nº ${p3(numero)}, DE ${data.ano}`;
export const doAutor = autores => { const a = autores[0]; return `(${a.fem ? 'Da Sra.' : 'Do Sr.'} ${a.nome.toUpperCase()}${autores.length > 1 ? ' e outros' : ''})`; };

// Autores: uma pessoa por linha, "Nome - PARTIDO/UF" (ou "Nome — PARTIDO / UF"). "Deputada" no começo deixa no feminino.
// Autoria, um por linha (ou separados por ";"). Aceita "Nome - PARTIDO/UF", "Nome (PARTIDO/UF)", "Nome, PARTIDO-UF", "Nome PARTIDO/UF",
// com ou sem "Dep.", "Deputado(a)", "Deputado Federal", "Sr./Sra." na frente (o bot já põe o tratamento; não sai dobrado).
const SIGLAS_UF = new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '));
const TRATAMENTO = /^(?:(deputad[oa])(?:\s*\(a\))?(?:\s+federal)?(?=\s|$)|dep(?:\.\s*|\s+)(ª\s*|a\.?\s+)?(?:federal\s+)?|(sra?)(?:\.\s*|\s+)|exm[oa](?:\.\s*|\s+))\s*/i;   // exige ponto ou espaço: "Depieri" e "Srinivas" ficam inteiros
export function autoresDe(txt, padrao = '') {
  const linhas = limpa(txt || padrao).split(/\n|;/).map(l => l.trim()).filter(Boolean);
  return linhas.map(l => {
    let fem = false, m;
    while ((m = TRATAMENTO.exec(l)) && m[0]) { if (/deputada/i.test(m[0]) || m[2] || /^sra/i.test(m[0])) fem = true; l = l.slice(m[0].length).trim(); }
    const p = /^(.+?)[\s,]*(?:[-–—]\s*)?\(?\s*([A-Za-zÀ-ú]+(?:\s?do\s?B)?)\s*[\/\-–—]\s*([A-Za-z]{2})\s*\)?\.?\s*$/.exec(l);
    if (p && SIGLAS_UF.has(p[3].toUpperCase())) return { nome: p[1].replace(/[\s,\-–—]+$/, '').trim(), partido: p[2].replace(/\s/g, '').toUpperCase().replace('PCDOB', 'PCdoB'), uf: p[3].toUpperCase(), fem };
    return { nome: l.replace(/\s*\(\s*\)\s*$/, ''), partido: '', uf: '', fem };
  });
}
const titulo = a => a.fem ? 'Deputada' : 'Deputado';
export const autoriaTxt = a => `${titulo(a)} ${a.nome}${a.partido || a.uf ? ' — ' + [a.partido, a.uf].filter(Boolean).join(' / ') : ''}`;
export const cargoAutor = a => `${a.fem ? 'Deputada Federal' : 'Deputado Federal'}${a.uf ? ' — ' + a.uf : ''}`;

// Linhas de divisão do texto (CAPÍTULO, TÍTULO, SEÇÃO, LIVRO, SUBSEÇÃO): ficam centralizadas e em negrito, fora da numeração dos artigos
export const ehDivisao = l => /^(t[íi]tulo|cap[íi]tulo|se[çc][ãa]o|subse[çc][ãa]o|livro)\s+[IVXLC\d]+/i.test(String(l).trim());
// Artigos do texto + artigo de vigência no fim, se faltar. Cada item: { texto, extras } ou { divisao: "CAPÍTULO I — ..." }
export function artigosProjeto(corpo, tipo) {
  const itens = [];
  let bloco = [];
  const semMarca = !temArtigos(corpo);   // vale para o texto todo, não para cada capítulo
  const fecha = () => { if (bloco.length) itens.push(...artigosDe(bloco.join('\n'), { semMarca })); bloco = []; };
  for (const l of limpa(corpo).split('\n')) { if (ehDivisao(l)) { fecha(); itens.push({ divisao: l.trim().toUpperCase() }); } else bloco.push(l); }
  fecha();
  const arts = itens;
  const temVig = arts.some(a => !a.divisao && /entra(m)? em vigor|vig[êe]ncia/i.test(a.texto + ' ' + a.extras.join(' ')));
  return { artigos: temVig ? arts : [...arts, { texto: TIPOS_PROJ[tipo].vig, extras: [] }], acrescentou: !temVig };
}
export const paragrafosJustificativa = txt => limpa(txt).split(/\n+/).map(l => l.trim()).filter(Boolean);

// Próximo número do tipo pelo que já está no canal (títulos "PROJETO DE LEI N° 007" e arquivos pl007_2006_... ou pl_n007...)
export function numerosProjeto(mensagens, tipo) {
  const T = TIPOS_PROJ[tipo], s = new Set();
  const reT = new RegExp(T.maiusc.replace(/ /g, '\\s+') + '\\s+N[°º]\\s*(\\d+)', 'i'), reA = new RegExp('^' + T.arq + '(?:_n)?(\\d{3})(?:\\d{8}\\.|_\\d{4}_)', 'i');   // pl007_2006_nome.pdf (atual) ou pl_n00720122006.pdf (antigo)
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
  let k = 0;
  for (const a of artigos) {
    if (a.divisao) { l.push(`**${a.divisao}**`, ''); continue; }
    k++; l.push(a.texto ? `**${prefixo(k)}** ${a.texto}` : `**${prefixo(k)}**`, ''); a.extras.forEach(e => l.push(e.replace(/^§\s*(\d+)\s*[º°o]?\s*/, '§$1º '), ''));
  }
  if (justificativa.length) { l.push('---', '', '**JUSTIFICATIVA**', ''); justificativa.forEach(p => l.push(p, '')); }
  l.push(`Sala das Sessões, ${extensoRP(data)}.`);
  for (const a of autores) l.push('', '🖊️ ***Assinado***', `*${a.nome.toUpperCase()}*`, cargoAutor(a));
  return l.join('\n');
}

// Mensagem de divulgação que acompanha o PDF (e a prévia no Discord), no modelo da Assembleia
const MATERIAS = [['pl', '📗', 'Projeto de Lei Ordinária (PL)'], ['pec', '🔖', 'Projeto de Emenda à Constituição (PEC)'], ['ple', '📕', 'Projeto de Lei Estadual (PLE)'], ['mp', '📒', 'Medida Provisória (MP)'], ['ppa', '💰', 'Plano Plurianual (PPA)']];
const partUf = a => [a.partido, a.uf].filter(Boolean).join('/');
const dep = a => `Dep. ${a.nome}${partUf(a) ? ` (${partUf(a)})` : ''}`;
export const tituloCurto = (tipo, numero, data) => `${TIPOS_PROJ[tipo].maiusc} Nº ${p3(numero)}/${data.ano}`;
export function divulgacaoProjeto({ tipo, numero, data, ementa, autores }, { urgente = false } = {}) {
  const [a0, ...co] = autores, x = c => c ? '(X)' : '(  )';
  const materias = MATERIAS.map(([t, e, n]) => `${e}  ${x(t === tipo)} ${n}`);
  materias.push(`📓  ${x(tipo === 'plp')} Outro: ${tipo === 'plp' ? 'Projeto de Lei Complementar (PLP)' : '(Especificar)'}`);
  return [
    `${EMOJI_BRASAO_RFB} **| REPÚBLICA FEDERAL DO BRASIL**`, `${EMOJI_ASSEMBLEIA} **| ASSEMBLEIA NACIONAL**`,
    `-# Gabinete d${a0.fem ? 'a Deputada' : 'o Deputado'} ${a0.nome}${a0.uf || a0.partido ? ' — ' + [a0.uf, a0.partido].filter(Boolean).join('/') : ''}`, '',
    `# \`\`${tituloCurto(tipo, numero, data)}\`\``, '',
    `**Autor(a):** ${dep(a0)}`, `**Coautor(es):** ${co.length ? co.map(dep).join('; ') : 'N/A'}`, `**Ementa:** ${ementa}`, '',
    '**Tipo de matéria:**', ...materias, '',
    '**Regime de Urgência:**', `🟢 ${x(urgente)} Sim`, `🔴 ${x(!urgente)} Não`, '',
    '**ASSINATURA**', ...autores.flatMap(a => [a.nome, `-# ${EMOJI_ASSEMBLEIA} ${deputadoPor(a)}`]),
  ].join('\n');
}
