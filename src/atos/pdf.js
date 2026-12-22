// PDF do ato, no layout do modelo decreto_n2510032006.docx (A4, margens de 2,54 cm, Arial 15, brasão no alto,
// ementa em vermelho recuada, artigos justificados, data e assinatura na 2ª página).
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { BRASAO_PNG, ASSINATURA_PNG } from './imagens.js';
import { TIPOS, tituloAto, fechoAto, prefixoArt } from './modelo.js';

const L = 595.28, A = 841.89, M = 72, LARG = L - 2 * M;      // A4 em pontos; margem de 1 polegada
const TAM = 15, LINHA = 24;                                  // corpo: Arial 15, linha exata de 24 pt
const bin = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
const PRETO = rgb(0, 0, 0), TEXTO = rgb(0x0f / 255, 0x11 / 255, 0x15 / 255), VERMELHO = rgb(1, 0, 0);

// Cria o documento e devolve as funções de desenho. `pos` guarda a página e a altura atuais.
export async function geraPdf(ato) {
  const pdf = await PDFDocument.create(), reg = await pdf.embedFont(StandardFonts.Helvetica), neg = await pdf.embedFont(StandardFonts.HelveticaBold);
  const brasao = await pdf.embedPng(bin(BRASAO_PNG)), assin = await pdf.embedPng(bin(ASSINATURA_PNG));
  const aceitos = new Set(reg.getCharacterSet());
  // Caracteres fora do alfabeto do PDF (emoji, aspas curvas raras...) viram o mais parecido, ou saem
  const troca = { '\u2018': "'", '\u2019': "'", '\u201a': "'", '\u2011': '-', '\u2010': '-', '\u2212': '-', '\u00a0': ' ', '\u2026': '...', '\u2192': '->' };
  const lim = t => Array.from(String(t)).map(c => { const k = c.codePointAt(0); return aceitos.has(k) ? c : (troca[c] ?? (k > 0xffff || k < 0x20 ? '' : '?')); }).join('');
  let pg = null, y = 0;
  const nova = () => { pg = pdf.addPage([L, A]); y = A - M; };
  // Largura sem "kerning": o PDF desenha as letras sem ele, e medir com ele deixaria espaços desiguais na justificação
  const larg = (f, t, s) => { let w = 0; for (const c of t) w += f.widthOfTextAtSize(c, s); return w; };
  const desce = h => { y -= h; };
  const cabe = h => y - h >= M - 0.01;

  // Quebra em linhas: [{ ps: [{t, f}], ... }]; cada palavra leva a sua fonte (negrito só no começo do artigo)
  function quebra(partes, s, larg1, largN) {
    // palavras: cada trecho do texto sem espaço; `cola` = vem grudado no anterior (ex.: a vírgula depois de "REPÚBLICA")
    const palavras = []; let fimEspaco = true;
    for (const { t, f } of partes) {
      const txt = lim(t);
      txt.split(/(\s+)/).forEach((w, k) => {
        if (!w) return;
        if (/^\s+$/.test(w)) { fimEspaco = true; return; }
        palavras.push({ w, f, cola: !fimEspaco && palavras.length > 0 }); fimEspaco = false;
      });
    }
    // junta as palavras coladas em "blocos" que não se separam na quebra de linha
    const blocos = [];
    for (const p of palavras) { if (p.cola && blocos.length) blocos[blocos.length - 1].push(p); else blocos.push([p]); }
    const linhas = []; let cur = [], usada = 0;
    const limite = () => (linhas.length ? largN : larg1) + 4;   // 4 pt de folga: o Word também aperta um pouco os espaços
    for (const b of blocos) {
      const w = b.reduce((a, p) => a + larg(p.f, p.w, s), 0), sp = cur.length ? larg(cur[cur.length - 1].f, ' ', s) : 0;
      if (cur.length && usada + sp + w > limite()) { linhas.push(cur); cur = []; usada = 0; }
      usada += (cur.length ? larg(cur[cur.length - 1].f, ' ', s) : 0) + w;
      b.forEach((p, k) => cur.push({ ...p, cola: k > 0 }));
    }
    if (cur.length) linhas.push(cur);
    return linhas;
  }
  // Desenha uma linha de palavras a partir de x; justificada espalha o que sobra entre os espaços
  function linhaTxt(ws, x, base, s, cor, largura, justifica) {
    const total = ws.reduce((a, p) => a + larg(p.f, p.w, s), 0), n = ws.filter(p => !p.cola).length - 1 + (ws[0].cola ? 1 : 0);
    const livre = justifica && n > 0 ? (largura - total) / n : larg(ws[0].f, ' ', s);
    let cx = x;
    ws.forEach((p, k) => { if (k > 0 && !p.cola) cx += livre; pg.drawText(p.w, { x: cx, y: base, size: s, font: p.f, color: cor }); cx += larg(p.f, p.w, s); });
  }
  // Parágrafo justificado, com recuo da 1ª linha e recuo à esquerda; linha de altura fixa `lh`. Quebra de página entre linhas.
  function paragrafo(partes, { s = TAM, lh = LINHA, esq = 0, prim = 0, cor = TEXTO, justifica = true, ajuste = 0.8 } = {}) {
    const linhas = quebra(partes, s, LARG - esq - prim, LARG - esq);
    linhas.forEach((ws, i) => {
      if (!cabe(lh)) nova();
      const ultima = i === linhas.length - 1;
      linhaTxt(ws, M + esq + (i === 0 ? prim : 0), y - lh * ajuste, s, cor, (i === 0 ? LARG - esq - prim : LARG - esq), justifica && !ultima);
      desce(lh);
    });
  }
  const vazia = (h = LINHA) => { if (!cabe(h)) nova(); desce(h); };

  // ---- Página 1 ----
  nova();
  const bw = 98.25, bh = 100.5;
  pg.drawImage(brasao, { x: (L - bw) / 2, y: y - bh, width: bw, height: bh }); desce(bh);
  desce(6);
  const titulo = lim(tituloAto(ato.tipo, ato.numero, ato.data));
  pg.drawText(titulo, { x: (L - larg(neg, titulo, 15)) / 2, y: y - 13.6, size: 15, font: neg, color: PRETO }); desce(17.25);
  vazia();
  paragrafo([{ t: ato.ementa, f: neg }], { s: 12.2, lh: 22, esq: 180, prim: 18.6, cor: VERMELHO, ajuste: 0.78 });
  vazia();
  paragrafo([{ t: TIPOS[ato.tipo].autoridade, f: neg }, { t: ', ' + ato.fundamento, f: reg }], { prim: 35.4 });
  for (const a of ato.artigos) {
    vazia();
    if (a.texto || !a.extras.length) paragrafo([{ t: a.prefixo, f: neg }, { t: ' ' + a.texto, f: reg }], { prim: 35.4 });
    for (const e of a.extras) { vazia(8); paragrafo([{ t: e, f: reg }], { prim: 35.4 }); }
  }

  // ---- Fecho: na 2ª página, como no modelo (se o texto já passou da 1ª, segue logo depois, junto com a assinatura) ----
  const nPag = pdf.getPageCount(), blocoAltura = 38 + 40 + 17.25 + 63 + 70 + (ato.referendas.length ? 30 + ato.referendas.length * 40 : 0);
  if (nPag === 1 || !cabe(blocoAltura)) nova(); else vazia(LINHA);
  const comeco = y;
  if (nPag === 1 || comeco === A - M) desce(38);
  paragrafo([{ t: ato.fecho, f: reg }], { lh: 20, justifica: false, cor: TEXTO, ajuste: 0.78 });
  desce(17.25);
  desce(63);
  const sw = 308.25, sh = 99.75;
  pg.drawImage(assin, { x: M - 21, y: y - 38, width: sw, height: sh });   // a linha da assinatura cruza o nome, como no modelo
  pg.drawText(lim(ato.assinante), { x: M, y: y - 13.6, size: TAM, font: reg, color: PRETO }); desce(17.25);
  if (ato.referendas.length) {
    desce(LINHA);
    pg.drawText('Referendado por:', { x: M, y: y - 13.6, size: TAM, font: reg, color: PRETO }); desce(17.25 + 20);
    for (const r of ato.referendas) {
      pg.drawText(lim(r.nome), { x: M, y: y - 13.6, size: TAM, font: reg, color: PRETO }); desce(17.25);
      if (r.cargo) { pg.drawText(lim(r.cargo), { x: M, y: y - 13.6, size: TAM, font: reg, color: PRETO }); desce(17.25); }
      desce(14);
    }
  }
  pdf.setTitle(`${TIPOS[ato.tipo].nome} nº ${String(ato.numero).padStart(2, '0')}`); pdf.setAuthor('Presidência da República'); pdf.setCreator('Arauto ALRP'); pdf.setProducer('Arauto ALRP');
  return pdf.save();
}

// Monta o ato completo (numeração, artigos com prefixo, fecho) a partir do rascunho aprovado
export function montaAto({ tipo = 'decreto', numero, data, ementa, fundamento, artigos, referendas = [], assinante }) {
  return { tipo, numero, data, ementa, fundamento, referendas, assinante, fecho: fechoAto(data), artigos: artigos.map((a, i) => ({ ...a, prefixo: prefixoArt(i + 1) })) };
}
