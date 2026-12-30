// PDF do ato da Presidência do STF no layout da Portaria GP nº 69/2019: brasão colorido, "Supremo Tribunal Federal" em letra
// cursiva (timbre) e "Gabinete da Presidência"; título centralizado em negrito; ementa recuada (acréscimo nosso); preâmbulo,
// CONSIDERANDO e RESOLVE em negrito; parágrafos separados por uma linha em branco, sem recuo; assinatura centralizada
// ("Ministro NOME" / "Presidente"). Mesmo escritor de PDF mínimo dos atos (pdfmin.js, Helvetica no lugar do Arial).
import { novoPdf, ops, largura, limpaTexto } from '../atos/pdfmin.js';
import { quebra, imagemIndexada, imagemTinta } from '../atos/pdf.js';
import { BRASAO } from '../atos/imagens.js';
import { deBase64 } from '../atos/pngcru.js';
import { tituloJud, prefixoJud, fimConsiderando } from './modelo.js';
import { TIMBRE_STF } from './imagens.js';

const L = 595.28, A = 841.89, ESQ = 85, DIR = 70, LARG = L - ESQ - DIR, MEIO = ESQ + LARG / 2, TOPO = 42, BASE = 48;
const TAM = 12.5, LINHA = 21, PAR = 14, PRETO = [0, 0, 0], CINZA = [0.25, 0.25, 0.25];
// Negrito escrito no Discord (**assim**) vira negrito no PDF; os asteriscos (e o itálico de um asterisco só) somem
const md = (t, base = 'reg') => String(t || '').replace(/(?<!\*)\*(?!\*)/g, '').split('**').map((x, k) => ({ t: x, f: k % 2 ? 'neg' : base })).filter(q => q.t);

export async function geraPdfJud(d) {
  const pdf = novoPdf({ titulo: tituloJud(d.tipo, d.numero, d.data), autor: `${d.assinante.tratamento} ${d.assinante.nome}` });
  let o = [], usadas = new Set(), y = 0, pag = 0;
  const rodape = () => { if (pag > 1 || pdf.numPaginas > 0) { const t = String(pag); o.push(ops.texto((L - largura('reg', t, 9)) / 2, 34, t, 9, 'reg', CINZA)); } };
  const nova = () => { if (o.length) { rodape(); pdf.pagina(o, usadas); } o = []; usadas = new Set(); y = A - TOPO; pag++; };
  const cabe = h => y - h >= BASE - 0.01, desce = h => { y -= h; };
  const txt = (x, yy, t, s, f, cor = PRETO) => o.push(ops.texto(x, yy, t, s, f, cor));
  const centro = (partes, s = TAM, meio = MEIO) => { if (!cabe(LINHA)) nova(); const ws = partes.map(q => ({ ...q, c: limpaTexto(q.t) })), w = ws.reduce((a, q) => a + largura(q.f, q.c, s), 0); let x = meio - w / 2; for (const q of ws) { txt(x, y - LINHA * 0.72, q.c, s, q.f); x += largura(q.f, q.c, s); } desce(LINHA); };
  function par(partes, { esq = 0, s = TAM, lh = LINHA, justifica = true } = {}) {
    const linhas = quebra(partes, s, LARG - esq, LARG - esq, 0.5);
    const cabem = Math.floor((y - BASE + 0.01) / lh); if (cabem < linhas.length && cabem < 2) nova();   // sem linha órfã no pé da página
    linhas.forEach((ws, k) => {
      if (!cabe(lh)) nova();
      const x = ESQ + esq, b = y - lh * 0.72, total = ws.reduce((a, q) => a + largura(q.f, q.w, s), 0), n = ws.filter(q => !q.cola).length - 1 + (ws[0].cola ? 1 : 0);
      const livre = justifica && k < linhas.length - 1 && n > 0 ? (LARG - esq - total) / n : largura(ws[0].f, ' ', s);
      let cx = x; ws.forEach((q, j) => { if (j > 0 && !q.cola) cx += livre; txt(cx, b, q.w, s, q.f); cx += largura(q.f, q.w, s); });
      desce(lh);
    });
  }
  // ---- Timbre ----
  nova();
  const br = imagemIndexada(pdf, deBase64(BRASAO.indice), deBase64(BRASAO.alfa)), bw = 58, bh = bw * 100.5 / 98.25;
  usadas.add(br); o.push(ops.imagem(br.nome, (L - bw) / 2, y - bh, bw, bh)); desce(bh + 6);
  const tm = imagemTinta(pdf, { alfaPng: deBase64(TIMBRE_STF.alfa), tinta: [20, 20, 20] }), tw = 222, th = tw * TIMBRE_STF.h / TIMBRE_STF.w;
  usadas.add(tm); o.push(ops.imagem(tm.nome, (L - tw) / 2, y - th, tw, th)); desce(th + 4);
  { const t = 'Gabinete da Presidência', c = limpaTexto(t); txt((L - largura('reg', c, 11)) / 2, y - 11, c, 11, 'reg', CINZA); desce(42); }
  // ---- Título, ementa e preâmbulo ----
  { const t = limpaTexto(tituloJud(d.tipo, d.numero, d.data) + '.'); txt((L - largura('neg', t, 13)) / 2, y - 13, t, 13, 'neg'); desce(13 + 26); }
  par(md(/[.!?]$/.test(d.ementa) ? d.ementa : d.ementa + '.'), { esq: LARG * 0.42, s: 11, lh: 15.5 }); desce(22);
  par([{ t: 'O PRESIDENTE DO SUPREMO TRIBUNAL FEDERAL', f: 'neg' }, ...md(', ' + d.fundamento + ',')]);
  d.considerandos.forEach((c, k) => { desce(PAR); par([{ t: 'CONSIDERANDO', f: 'neg' }, ...md(' ' + c + fimConsiderando(k, d.considerandos.length))]); });
  // ---- RESOLVE ----
  desce(PAR);
  if (d.corpo.modo === 'livre') {
    const [p1, ...resto] = d.corpo.paragrafos;
    par([{ t: 'RESOLVE', f: 'neg' }, ...md(p1 ? ', ' + p1 : ',')]);
    for (const p of resto) { desce(PAR); par(md(p)); }
  } else {
    par([{ t: 'RESOLVE:', f: 'neg' }], { justifica: false });
    let k = 0;
    for (const a of d.corpo.artigos) {
      if (a.divisao) { desce(PAR); centro([{ t: a.divisao, f: 'neg' }]); continue; }
      desce(PAR); k++;
      par(a.texto ? [{ t: prefixoJud(k), f: 'neg' }, ...md(' ' + a.texto)] : [{ t: prefixoJud(k), f: 'neg' }]);
      for (const e of a.extras) par(md(e));
    }
  }
  // ---- Assinatura (espaço para a rubrica, nome e "Presidente" centralizados um pouco à direita, como no modelo) ----
  const meioAss = MEIO + 30;
  if (!cabe(50 + LINHA * 2)) nova(); else desce(50);
  centro([{ t: d.assinante.tratamento + ' ', f: 'reg' }, { t: d.assinante.nome, f: 'neg' }], TAM, meioAss);
  y += 4; centro([{ t: d.assinante.cargo, f: 'reg' }], TAM, meioAss);
  nova();
  return pdf.salva();
}
