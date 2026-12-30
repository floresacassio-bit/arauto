// PDF do ato da Presidência do STF: brasão, "SUPREMO TRIBUNAL FEDERAL", "Diário da Justiça Eletrônico", título, ementa recuada,
// preâmbulo, considerandos, RESOLVE:, artigos, "Publique-se. Registre-se. Cumpra-se.", data e assinatura eletrônica.
// Mesmo escritor de PDF mínimo dos atos (pdfmin.js, Helvetica).
import { novoPdf, ops, largura, limpaTexto } from '../atos/pdfmin.js';
import { quebra, imagemIndexada } from '../atos/pdf.js';
import { BRASAO } from '../atos/imagens.js';
import { deBase64 } from '../atos/pngcru.js';
import { extensoRP } from '../tempo.js';
import { tituloJud, prefixoJud } from './modelo.js';

// Negrito escrito no Discord (**assim**) vira negrito no PDF; os asteriscos somem
const md = (t, base = 'reg') => String(t || '').replace(/(?<!\*)\*(?!\*)/g, '').split('**').map((x, k) => ({ t: x, f: k % 2 ? 'neg' : base })).filter(q => q.t);
const L = 595.28, A = 841.89, M = 72, LARG = L - 2 * M, TAM = 12, LINHA = 18, RECUO = 35.4, PRETO = [0, 0, 0], CINZA = [0.35, 0.35, 0.35];

export async function geraPdfJud(d) {
  const pdf = novoPdf({ titulo: tituloJud(d.tipo, d.numero, d.data), autor: d.assinante.nome });
  let o = [], usadas = new Set(), y = 0, pag = 0;
  const rodape = () => { const t = String(pag); o.push(ops.texto((L - largura('reg', t, 9)) / 2, 36, t, 9, 'reg', CINZA)); };
  const nova = () => { if (o.length) { rodape(); pdf.pagina(o, usadas); } o = []; usadas = new Set(); y = A - M; pag++; };
  const cabe = h => y - h >= M - 0.01, desce = h => { y -= h; };
  const txt = (x, yy, t, s, f, cor = PRETO) => o.push(ops.texto(x, yy, t, s, f, cor));
  const centro = (t, s, f, cor) => { if (!cabe(s + 6)) nova(); const c = limpaTexto(t); txt((L - largura(f, c, s)) / 2, y - s, c, s, f, cor); desce(s + 6); };
  function par(partes, { esq = 0, prim = RECUO, justifica = true } = {}) {
    const linhas = quebra(partes, TAM, LARG - esq - prim, LARG - esq, 1);
    linhas.forEach((ws, k) => {
      if (!cabe(LINHA)) nova();
      const x = M + esq + (k === 0 ? prim : 0), lw = k === 0 ? LARG - esq - prim : LARG - esq, b = y - LINHA * 0.78;
      const total = ws.reduce((a, q) => a + largura(q.f, q.w, TAM), 0), n = ws.filter(q => !q.cola).length - 1 + (ws[0].cola ? 1 : 0);
      const livre = justifica && k < linhas.length - 1 && n > 0 ? (lw - total) / n : largura(ws[0].f, ' ', TAM);
      let cx = x; ws.forEach((q, j) => { if (j > 0 && !q.cola) cx += livre; txt(cx, b, q.w, TAM, q.f); cx += largura(q.f, q.w, TAM); });
      desce(LINHA);
    });
  }
  nova();
  const br = imagemIndexada(pdf, deBase64(BRASAO.indice), deBase64(BRASAO.alfa)), bw = 62, bh = 63.5;
  usadas.add(br); o.push(ops.imagem(br.nome, (L - bw) / 2, y - bh, bw, bh)); desce(bh + 10);
  centro('SUPREMO TRIBUNAL FEDERAL', 14, 'neg'); centro('Diário da Justiça Eletrônico', 10, 'reg', CINZA); desce(18);
  centro(tituloJud(d.tipo, d.numero, d.data) + '.', 12.5, 'neg'); desce(12);
  par(md(d.ementa), { esq: LARG * 0.45, prim: 0 }); desce(12);
  par([{ t: 'O PRESIDENTE DO SUPREMO TRIBUNAL FEDERAL', f: 'neg' }, ...md(', ' + d.fundamento + (d.considerandos.length ? ';' : ','))]);
  for (const c of d.considerandos) { desce(8); par([{ t: 'CONSIDERANDO', f: 'neg' }, ...md(' ' + c + ';')]); }
  desce(8); par([{ t: 'RESOLVE:', f: 'neg' }], { justifica: false });
  let k = 0;
  for (const a of d.artigos) {
    if (a.divisao) { desce(12); centro(a.divisao, TAM, 'neg'); continue; }
    desce(8); k++;
    par(a.texto ? [{ t: prefixoJud(k), f: 'neg' }, ...md(' ' + a.texto)] : [{ t: prefixoJud(k), f: 'neg' }]);
    for (const e of a.extras) par(md(e));
  }
  if (!cabe(LINHA * 7 + 40)) nova(); else desce(16);
  par([{ t: 'Publique-se. Registre-se. Cumpra-se.', f: 'neg' }], { justifica: false }); desce(14);
  par([{ t: `Brasília, ${extensoRP(d.data)}.`, f: 'reg' }], { justifica: false }); desce(30);
  centro(`${d.assinante.tratamento} ${d.assinante.nome}`, TAM, 'neg'); centro(d.assinante.cargo, TAM, 'reg'); desce(4);
  centro('(Assinado e datado eletronicamente)', 10, 'reg', CINZA);
  nova();
  return pdf.salva();
}
