// PDF do projeto: A4, brasão, "ASSEMBLEIA NACIONAL", gabinete, título, ementa recuada, autoria, artigos, justificativa,
// "Sala das Sessões" e assinatura dos autores. Mesmo escritor de PDF mínimo dos atos (pdfmin.js), sem biblioteca.
import { novoPdf, ops, largura, limpaTexto } from '../atos/pdfmin.js';
import { quebra } from '../atos/pdf.js';
import { BRASAO } from '../atos/imagens.js';
import { pngCru, deBase64 } from '../atos/pngcru.js';
import { extensoRP } from '../tempo.js';
import { TIPOS_PROJ, tituloProjeto, autoriaTxt, cargoAutor } from './modelo.js';

const L = 595.28, A = 841.89, M = 72, LARG = L - 2 * M, TAM = 13, LINHA = 20;
const PRETO = [0, 0, 0], TEXTO = [0x0f / 255, 0x11 / 255, 0x15 / 255], CINZA = [0.35, 0.35, 0.35];

export async function geraPdfProjeto(p) {
  const T = TIPOS_PROJ[p.tipo], pdf = novoPdf({ titulo: `${T.nome} nº ${String(p.numero).padStart(3, '0')}`, autor: p.autores.map(a => a.nome).join(', ') });
  const i = pngCru(deBase64(BRASAO.indice)), m = pngCru(deBase64(BRASAO.alfa));
  const brasao = pdf.imagem({ w: i.w, h: i.h, paleta: i.plte, dados: i.dados, mascara: { w: m.w, h: m.h, dados: m.dados } });
  let o = [], usadas = new Set(), y = 0;
  const nova = () => { if (o.length) pdf.pagina(o, usadas); o = []; usadas = new Set(); y = A - M; };
  const cabe = h => y - h >= M - 0.01, desce = h => { y -= h; }, vazia = (h = LINHA) => { if (!cabe(h)) nova(); desce(h); };
  const txt = (x, yy, t, s, f, cor) => o.push(ops.texto(x, yy, t, s, f, cor));
  const centro = (t, s, f, cor = PRETO) => { const c = limpaTexto(t); if (!cabe(s + 6)) nova(); txt((L - largura(f, c, s)) / 2, y - s, c, s, f, cor); desce(s + 6); };
  function par(partes, { s = TAM, lh = LINHA, esq = 0, prim = 0, cor = TEXTO, justifica = true } = {}) {
    const linhas = quebra(partes, s, LARG - esq - prim, LARG - esq);
    linhas.forEach((ws, k) => {
      if (!cabe(lh)) nova();
      const x = M + esq + (k === 0 ? prim : 0), lw = k === 0 ? LARG - esq - prim : LARG - esq, base = y - lh * 0.78;
      const total = ws.reduce((a, q) => a + largura(q.f, q.w, s), 0), n = ws.filter(q => !q.cola).length - 1 + (ws[0].cola ? 1 : 0);
      const livre = justifica && k < linhas.length - 1 && n > 0 ? (lw - total) / n : largura(ws[0].f, ' ', s);
      let cx = x; ws.forEach((q, j) => { if (j > 0 && !q.cola) cx += livre; txt(cx, base, q.w, s, q.f, cor); cx += largura(q.f, q.w, s); });
      desce(lh);
    });
  }
  nova();
  const bw = 70, bh = 71.6; usadas.add(brasao); o.push(ops.imagem(brasao.nome, (L - bw) / 2, y - bh, bw, bh)); desce(bh + 8);
  centro('ASSEMBLEIA NACIONAL', 14, 'neg');
  const a0 = p.autores[0]; centro(`Gabinete d${a0.fem ? 'a Deputada' : 'o Deputado'} ${a0.nome}`, 10.5, 'reg', CINZA);
  vazia(10);
  centro(tituloProjeto(p.tipo, p.numero, p.data), 13.5, 'neg');
  vazia(6);
  par([{ t: p.ementa, f: 'reg' }], { s: 11.5, lh: 17, esq: 200, cor: TEXTO });
  vazia(10);
  par([{ t: 'Autoria: ', f: 'neg' }, { t: p.autores.map(autoriaTxt).join('; '), f: 'reg' }], { justifica: false });
  vazia(8);
  par([{ t: T.verbo, f: 'reg' }], { prim: 35.4, justifica: false });
  p.artigos.forEach((a, k) => {
    vazia(8);
    par(a.texto ? [{ t: (k < 9 ? `Art. ${k + 1}º` : `Art. ${k + 1}.`), f: 'neg' }, { t: ' ' + a.texto, f: 'reg' }] : [{ t: `Art. ${k + 1}º`, f: 'neg' }], { prim: 35.4 });
    for (const e of a.extras) { vazia(6); par([{ t: e, f: 'reg' }], { prim: 35.4 }); }
  });
  if (p.justificativa.length) {
    vazia(26); centro('JUSTIFICATIVA', 13, 'neg'); vazia(6);
    for (const t of p.justificativa) { par([{ t, f: 'reg' }], { prim: 35.4 }); vazia(8); }
  }
  vazia(18);
  par([{ t: `Sala das Sessões, ${extensoRP(p.data)}.`, f: 'reg' }], { justifica: false });
  for (const a of p.autores) {
    if (!cabe(80)) nova(); else desce(44);
    const linha = limpaTexto(a.nome.toUpperCase()), w = Math.max(largura('neg', linha, TAM), 180);
    o.push(ops.linha(M, y, M + w, y, 0.6));
    txt(M, y - 14, linha, TAM, 'neg', PRETO); desce(18);
    txt(M, y - 13, limpaTexto(cargoAutor(a)), 11.5, 'reg', TEXTO); desce(16);
  }
  nova();
  return pdf.salva();
}
