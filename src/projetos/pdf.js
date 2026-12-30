// PDF do projeto no layout do modelo da Assembleia (pl007_2006_serraglio.pdf): A4, Arial 12 com entrelinha de 18 pt, margens de
// 91,5 pt à esquerda e 62,7 pt à direita, recuo de 2,5 cm na 1ª linha, título e "(Do Sr. ...)" centralizados, ementa recuada à direita,
// divisões (CAPÍTULO...) centralizadas em negrito, alíneas recuadas, assinatura depois dos artigos, JUSTIFICAÇÃO em página nova,
// "Sala das Sessões" à direita e a assinatura de novo (nome em negrito e partido/UF), e o número da página no rodapé. Mesmo escritor de PDF mínimo dos atos (pdfmin.js).
import { novoPdf, ops, largura, limpaTexto } from '../atos/pdfmin.js';
import { quebra, imagemTinta } from '../atos/pdf.js';
import { extensoRP } from '../tempo.js';
import { TIPOS_PROJ, tituloPdf, doAutor } from './modelo.js';

const L = 595.92, A = 842.88, ESQ = 91.5, DIR = 62.7, LARG = L - ESQ - DIR, TOPO = 70, BASE = 70, MEIO = ESQ + LARG / 2;
const TAM = 12, LINHA = 18, ENTRE = 6, RECUO = 70.9;
const PRETO = [0, 0, 0], ALINEA = /^[a-z]\)\s/;

export async function geraPdfProjeto(p) {
  const T = TIPOS_PROJ[p.tipo], pdf = novoPdf({ titulo: `${T.nome} nº ${String(p.numero).padStart(3, '0')}, de ${p.data.ano}`, autor: p.autores.map(a => a.nome).join(', ') });
  let o = [], usadas = new Set(), y = 0, pag = 0;
  const rodape = () => { const n = String(pag); o.push(ops.texto((L - largura('reg', n, 9)) / 2, A - 817.6 - 8, n, 9, 'reg', PRETO)); };
  const nova = () => { if (o.length) { rodape(); pdf.pagina(o, usadas); } o = []; usadas = new Set(); y = A - TOPO; pag++; };
  const cabe = h => y - h >= BASE - 0.01, desce = h => { y -= h; };
  const txt = (x, yy, t, s, f) => o.push(ops.texto(x, yy, t, s, f, PRETO));
  const base = (lh = LINHA) => y - (lh - TAM) / 2 - TAM * 0.83;   // linha de base dentro da faixa da linha
  const centro = (partes, s = TAM, meio = MEIO) => { if (!cabe(LINHA)) nova(); const w = partes.reduce((a, q) => a + largura(q.f, limpaTexto(q.t), s), 0); let x = meio - w / 2; for (const q of partes) { const c = limpaTexto(q.t); txt(x, base(), c, s, q.f); x += largura(q.f, c, s); } desce(LINHA); };
  const direita = t => { if (!cabe(LINHA)) nova(); const c = limpaTexto(t); txt(L - DIR - largura('reg', c, TAM), base(), c, TAM, 'reg'); desce(LINHA); };
  function par(partes, { esq = 0, prim = RECUO, lh = LINHA, justifica = true } = {}) {
    const linhas = quebra(partes, TAM, LARG - esq - prim, LARG - esq, 0.01);   // sem folga, como o navegador que gerou o modelo
    // órfãs e viúvas (como o navegador): nunca 1 linha só no pé da página nem 1 linha só no topo da seguinte
    const cabem = Math.floor((y - BASE + 0.01) / lh);
    let quebraEm = -1;
    if (cabem < linhas.length) { if (cabem < 2) nova(); else quebraEm = linhas.length - cabem < 2 ? cabem - 1 : cabem; }
    linhas.forEach((ws, k) => {
      if (k === quebraEm || !cabe(lh)) nova();
      const x = ESQ + esq + (k === 0 ? prim : 0), lw = k === 0 ? LARG - esq - prim : LARG - esq, b = base(lh);
      const total = ws.reduce((a, q) => a + largura(q.f, q.w, TAM), 0), n = ws.filter(q => !q.cola).length - 1 + (ws[0].cola ? 1 : 0);
      const livre = justifica && k < linhas.length - 1 && n > 0 ? (lw - total) / n : largura(ws[0].f, ' ', TAM);
      let cx = x; ws.forEach((q, j) => { if (j > 0 && !q.cola) cx += livre; txt(cx, b, q.w, TAM, q.f); cx += largura(q.f, q.w, TAM); });
      desce(lh);
    });
  }
  // ---- Cabeçalho ----
  nova(); desce(79.1 - TOPO - (LINHA - 13.4) / 2 - 1.1);
  centro([{ t: tituloPdf(p.tipo, p.numero, p.data), f: 'neg' }]);
  centro([{ t: doAutor(p.autores), f: 'reg' }]);
  desce(144.4 - 97.1 - LINHA + 0.8);
  par([{ t: p.ementa, f: 'reg' }], { esq: 312.4 - ESQ, prim: 0, lh: 16.2 });
  desce(272.6 - 225.4 - 16.2 - 0.6);
  par([{ t: 'A ASSEMBLEIA NACIONAL', f: 'neg' }, { t: ' ' + T.verbo.replace(/^A ASSEMBLEIA NACIONAL\s*/, ''), f: 'reg' }], { justifica: false });
  // ---- Artigos ----
  let k = 0, primeiro = true;
  for (const a of p.artigos) {
    if (a.divisao) { desce(primeiro ? 13.5 : 14.3); centro([{ t: a.divisao, f: 'neg' }]); desce(primeiro ? 2.3 : 1.5); primeiro = false; continue; }
    desce(primeiro ? ENTRE + 2 : ENTRE); primeiro = false; k++;
    const pre = k < 10 ? `Art. ${k}º` : `Art. ${k}.`;
    par(a.texto ? [{ t: pre, f: 'neg' }, { t: ' ' + a.texto, f: 'reg' }] : [{ t: pre, f: 'neg' }]);
    for (const e of a.extras) { desce(ENTRE); par([{ t: e, f: 'reg' }], ALINEA.test(e) ? { esq: 17 } : {}); }   // alíneas: bloco recuado 17 pt
  }
  // ---- Assinaturas: no modelo, depois dos artigos (sem "Sala das Sessões") e de novo no fim da justificação (com ela) ----
  const sig = p.assinatura ? imagemTinta(pdf, p.assinatura) : null;
  const assinaturas = (antes, entrePartido, meio = MEIO) => p.autores.forEach((a, j) => {
    const espaco = (j ? 40 : antes) + LINHA + entrePartido + LINHA;
    if (!cabe(espaco)) nova(); else desce(j ? 40 : antes);
    if (sig && j === 0) { const kk = Math.min(240 / sig.w, 75 / sig.h), w = sig.w * kk, h = sig.h * kk; usadas.add(sig); o.push(ops.imagem(sig.nome, meio + 12 - w / 2, y - 16, w, h)); }
    centro([{ t: (a.fem ? 'Deputada ' : 'Deputado ') + a.nome.toUpperCase(), f: 'neg' }], TAM, meio);
    desce(entrePartido);
    if (a.partido || a.uf) centro([{ t: [a.partido, a.uf].filter(Boolean).join('/'), f: 'reg' }], TAM, meio);
  });
  if (p.justificativa.length) {
    assinaturas(94.5, 0);
    nova(); centro([{ t: 'JUSTIFICAÇÃO', f: 'neg' }]); desce(18);
    p.justificativa.forEach((t, j) => { if (j) desce(ENTRE + 2); par([{ t, f: 'reg' }]); });
  }
  desce(LINHA); direita(`Sala das Sessões, em ${extensoRP(p.data)}.`);
  assinaturas(86.3, 7.5, MEIO + 35.4);   // no fecho, o modelo desloca o bloco 35 pt para a direita
  nova();
  return pdf.salva();
}
