// PDF do ato, no layout do modelo decreto_n2510032006.docx (A4, margens de 2,54 cm, Arial/Helvetica 15, brasão no alto,
// ementa em vermelho recuada, artigos justificados, data e assinatura na 2ª página). Sem biblioteca de PDF (ver pdfmin.js).
import { novoPdf, ops, largura, limpaTexto } from './pdfmin.js';
import { BRASAO, ASSINATURA_PADRAO } from './imagens.js';
import { pngCru, deBase64 } from './pngcru.js';
import { TIPOS, tituloAto, fechoAto, prefixoArt, autoridadeAto, semVerbo } from './modelo.js';

const L = 595.28, A = 841.89, M = 72, LARG = L - 2 * M;      // A4 em pontos; margem de 1 polegada
const TAM = 15, LINHA = 24;                                  // corpo: 15 pt, linha exata de 24 pt
const PRETO = [0, 0, 0], TEXTO = [0x0f / 255, 0x11 / 255, 0x15 / 255], VERMELHO = [1, 0, 0];

// Quebra em linhas de palavras; cada palavra leva a sua fonte (negrito só no começo) e `cola` quando vem grudada na anterior (ex.: a vírgula)
export function quebra(partes, s, larg1, largN, folga = 4) {
  const palavras = []; let fimEspaco = true;
  for (const { t, f } of partes) for (const w of limpaTexto(t).split(/(\s+)/)) {
    if (!w) continue;
    if (/^\s+$/.test(w)) { fimEspaco = true; continue; }
    palavras.push({ w, f, cola: !fimEspaco && palavras.length > 0 }); fimEspaco = false;
  }
  const blocos = [];
  for (const p of palavras) { if (p.cola && blocos.length) blocos[blocos.length - 1].push(p); else blocos.push([p]); }
  const linhas = []; let cur = [], usada = 0;
  const limite = () => (linhas.length ? largN : larg1) + folga;   // 4 pt de folga nos atos: o Word também aperta um pouco os espaços
  for (const b of blocos) {
    const w = b.reduce((a, p) => a + largura(p.f, p.w, s), 0), sp = cur.length ? largura(cur[cur.length - 1].f, ' ', s) : 0;
    if (cur.length && usada + sp + w > limite()) { linhas.push(cur); cur = []; usada = 0; }
    usada += (cur.length ? largura(cur[cur.length - 1].f, ' ', s) : 0) + w;
    b.forEach((p, k) => cur.push({ ...p, cola: k > 0 }));
  }
  if (cur.length) linhas.push(cur);
  return linhas;
}

// Imagens do PDF a partir de PNG "cru" (os dados comprimidos entram como estão, sem decodificar: quase nenhum CPU)
export const imagemIndexada = (pdf, indicePng, alfaPng) => { const i = pngCru(indicePng), m = pngCru(alfaPng); return pdf.imagem({ w: i.w, h: i.h, paleta: i.plte, dados: i.dados, mascara: { w: m.w, h: m.h, dados: m.dados } }); };
// Zeros em RunLengthDecode (128 por par de bytes): a base de cor única da assinatura quase não ocupa espaço
const zerosRL = n => { const pares = Math.ceil(n / 128), o = new Uint8Array(pares * 2 + 1); for (let k = 0; k < pares; k++) { o[k * 2] = 129; o[k * 2 + 1] = 0; } o[pares * 2] = 128; return o; };
export const imagemTinta = (pdf, { alfaPng, tinta }) => { const m = pngCru(alfaPng); const r = pdf.imagem({ w: m.w, h: m.h, paleta: Uint8Array.from(tinta.map(v => Math.max(0, Math.min(255, v)))), dados: zerosRL(m.w * m.h), filtro: 'RunLengthDecode', preditor: false, mascara: { w: m.w, h: m.h, dados: m.dados } }); return { ...r, w: m.w, h: m.h }; };

export async function geraPdf(ato) {
  const ass = ato.assinante, pdf = novoPdf({ titulo: `${TIPOS[ato.tipo].nome} nº ${String(ato.numero).padStart(2, '0')}`, autor: ass.nome });
  const brasao = imagemIndexada(pdf, deBase64(BRASAO.indice), deBase64(BRASAO.alfa));
  let ops_ = [], usadas = new Set(), y = 0;
  const nova = () => { if (ops_.length) pdf.pagina(ops_, usadas); ops_ = []; usadas = new Set(); y = A - M; };
  const desce = h => { y -= h; }, cabe = h => y - h >= M - 0.01, vazia = (h = LINHA) => { if (!cabe(h)) nova(); desce(h); };
  const texto = (x, yy, t, s, f, cor) => ops_.push(ops.texto(x, yy, t, s, f, cor));
  const img = (im, x, yy, w, h) => { usadas.add(im); ops_.push(ops.imagem(im.nome, x, yy, w, h)); };

  // Parágrafo justificado, com recuo da 1ª linha e à esquerda; linha de altura fixa `lh`; quebra de página entre linhas
  function paragrafo(partes, { s = TAM, lh = LINHA, esq = 0, prim = 0, cor = TEXTO, justifica = true, ajuste = 0.8 } = {}) {
    const linhas = quebra(partes, s, LARG - esq - prim, LARG - esq);
    linhas.forEach((ws, i) => {
      if (!cabe(lh)) nova();
      const x = M + esq + (i === 0 ? prim : 0), largura_ = i === 0 ? LARG - esq - prim : LARG - esq, base = y - lh * ajuste;
      const total = ws.reduce((a, p) => a + largura(p.f, p.w, s), 0), n = ws.filter(p => !p.cola).length - 1 + (ws[0].cola ? 1 : 0);
      const livre = justifica && i < linhas.length - 1 && n > 0 ? (largura_ - total) / n : largura(ws[0].f, ' ', s);
      let cx = x; ws.forEach((p, k) => { if (k > 0 && !p.cola) cx += livre; texto(cx, base, p.w, s, p.f, cor); cx += largura(p.f, p.w, s); });
      desce(lh);
    });
  }

  // ---- Página 1 ----
  nova();
  const bw = 98.25, bh = 100.5;
  img(brasao, (L - bw) / 2, y - bh, bw, bh); desce(bh);
  desce(6);
  const titulo = limpaTexto(tituloAto(ato.tipo, ato.numero, ato.data));
  texto((L - largura('neg', titulo, 15)) / 2, y - 13.6, titulo, 15, 'neg', PRETO); desce(17.25);
  vazia();
  paragrafo([{ t: ato.ementa, f: 'neg' }], { s: 12.2, lh: 22, esq: 180, prim: 18.6, cor: VERMELHO, ajuste: 0.78 });
  vazia();
  if (ato.preambulo) paragrafo(ato.preambulo.neg ? [{ t: ato.preambulo.neg, f: 'neg' }, { t: ato.preambulo.resto, f: 'reg' }] : [{ t: ato.preambulo.resto, f: 'reg' }], { prim: 35.4 });
  // Considerandos (se houver): um parágrafo cada, e o verbo ("DECRETA:"/"RESOLVE:") sozinho na linha seguinte
  if (ato.considerandos && ato.considerandos.length) {
    for (const c of ato.considerandos) { vazia(8); paragrafo([{ t: 'CONSIDERANDO', f: 'neg' }, { t: ' ' + c + ';', f: 'reg' }], { prim: 35.4 }); }
    vazia(8); paragrafo([{ t: ato.verbo.toUpperCase() + ':', f: 'neg' }], { prim: 35.4, justifica: false });
  }
  for (const a of ato.artigos) {
    vazia();
    if (a.texto || !a.extras.length) paragrafo(a.prefixo ? [{ t: a.prefixo, f: 'neg' }, { t: ' ' + a.texto, f: 'reg' }] : [{ t: a.texto, f: 'reg' }], { prim: 35.4 });
    for (const e of a.extras) { vazia(8); paragrafo([{ t: e, f: 'reg' }], { prim: 35.4 }); }
  }

  // ---- Fecho: na 2ª página, como no modelo (se o texto já passou da 1ª, segue logo depois, junto com a assinatura) ----
  const padrao = !ass.imagem && ass.padrao, sig = ass.imagem ? imagemTinta(pdf, ass.imagem) : padrao ? imagemTinta(pdf, { alfaPng: deBase64(ASSINATURA_PADRAO.alfa), tinta: ASSINATURA_PADRAO.tinta }) : null;
  // imagem do modelo (Presidente): 308 x 100 pt, com a linha cruzando o nome. Imagem enviada: cabe em 260 x 90 pt, em cima do nome.
  let iw = 0, ih = 0, reserva = 40;
  if (sig) { if (padrao) { iw = 308.25; ih = 99.75; reserva = 63; } else { const k = Math.min(260 / sig.w, 90 / sig.h); iw = sig.w * k; ih = sig.h * k; reserva = ih + 8; } }
  const nPag = pdf.numPaginas + 1, linhasCargo = ato.mostraCargo && ass.cargo ? 1 : 0, blocoAltura = 38 + 40 + 17.25 + reserva + 17.25 * (1 + linhasCargo) + (ato.referendas.length ? 30 + ato.referendas.length * 40 : 0);
  if (nPag === 1 || !cabe(blocoAltura)) nova(); else vazia(LINHA);
  if (nPag === 1 || y === A - M) desce(38);
  paragrafo([{ t: ato.fecho, f: 'reg' }], { lh: 20, justifica: false, cor: TEXTO, ajuste: 0.78 });
  desce(17.25);
  desce(reserva);
  if (sig) { if (padrao) img(sig, M - 21, y - 38, iw, ih); else img(sig, M, y - 3, iw, ih); }   // padrão: a linha da assinatura cruza o nome, como no modelo
  texto(M, y - 13.6, ass.nome, TAM, 'reg', PRETO); desce(17.25);
  if (linhasCargo) { texto(M, y - 13.6, ass.cargo, TAM, 'reg', PRETO); desce(17.25); }
  if (ato.referendas.length) {
    desce(LINHA);
    texto(M, y - 13.6, 'Referendado por:', TAM, 'reg', PRETO); desce(17.25 + 20);
    for (const r of ato.referendas) {
      texto(M, y - 13.6, r.nome, TAM, 'reg', PRETO); desce(17.25);
      if (r.cargo) { texto(M, y - 13.6, r.cargo, TAM, 'reg', PRETO); desce(17.25); }
      desce(14);
    }
  }
  nova();   // grava a última página
  return pdf.salva();
}

// Monta o ato completo a partir do rascunho aprovado.
// assinante: { nome, cargo?, imagem?: { alfaPng, tinta }, padrao?: true (usa a assinatura do modelo) }
export function montaAto({ tipo = 'decreto', numero, data, ementa, fundamento, considerandos = [], artigos, referendas = [], assinante }) {
  const T = TIPOS[tipo], ass = typeof assinante === 'string' ? { nome: assinante, padrao: true } : assinante;
  let preambulo = null;
  if (T.estilo === 'artigos') {
    const aut = autoridadeAto(tipo, ass.cargo);
    if (!aut) throw new Error(`Informe o cargo de quem assina (campo "Quem assina": Nome - Cargo): ${T.nome.toLowerCase()} começa com "O/A <CARGO>, no uso das atribuições...".`);
    // Com considerandos, o preâmbulo termina em vírgula e o verbo vem depois deles
    preambulo = { neg: aut.neg, resto: aut.meio.replace(/^, /, ', ') + (considerandos.length ? semVerbo(fundamento) + ',' : fundamento) };
  } else if (fundamento) preambulo = { neg: '', resto: fundamento };
  const mostraCargo = !(tipo === 'decreto' && /^presidente da rep[uú]blica$/i.test(String(ass.cargo || '').trim()));
  return { tipo, numero, data, ementa, preambulo, considerandos: T.estilo === 'artigos' ? considerandos : [], verbo: T.verbo || '', referendas, assinante: ass, mostraCargo, fecho: fechoAto(data, tipo), artigos: artigos.map((a, i) => ({ ...a, prefixo: T.estilo === 'artigos' ? prefixoArt(i + 1) : '' })) };
}
