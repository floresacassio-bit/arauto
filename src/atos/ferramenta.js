// Ferramenta de assinatura (página /assinatura): roda no NAVEGADOR de quem usa, não no Worker.
// O plano gratuito da Cloudflare dá só 10 ms de CPU por pedido; abrir uma foto e tirar o fundo gasta bem mais que isso.
// A página tira o fundo (sem IA: cálculo direto, que não inventa nem apaga traços) e baixa um PNG pronto, que o bot só repassa ao PDF.
//
// O código está numa string (SCRIPT) para ser usado igual na página e nos testes: new Function(SCRIPT + '; return {...}')().
export const SCRIPT = `
function tiraFundo(d, w, h, opc) {
  opc = opc || {};
  var LARGURA_MAX = 1000, n = w * h;
  // 1) PNG que já tem transparência: usa a que veio
  var semFundo = 0; for (var k = 3; k < d.length; k += 4) if (d[k] < 250) semFundo++;
  var jaTransparente = semFundo / n > 0.02, alfa = new Float32Array(n), tinta = [0, 0, 0];
  var lum = function (r, g, b) { return 0.299 * r + 0.587 * g + 0.114 * b; };
  if (jaTransparente) {
    for (var k2 = 0; k2 < n; k2++) alfa[k2] = d[k2 * 4 + 3] / 255;
  } else {
    // 2) fundo claro: a luminância de cada pixel, dividida pelo fundo local (sombras), vira transparência
    var borda = [], faixa = Math.max(2, Math.round(Math.min(w, h) * 0.04));
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (x < faixa || y < faixa || x >= w - faixa || y >= h - faixa) { var kb = (y * w + x) * 4; borda.push(lum(d[kb], d[kb + 1], d[kb + 2])); }
    borda.sort(function (a, b) { return a - b; });
    var fundo = borda[Math.floor(borda.length * 0.5)], claros = borda.filter(function (v) { return v >= fundo - 25; }).length / borda.length;
    if (fundo < 150 || claros < 0.85) throw new Error('O fundo da imagem não é branco nem claro, então não consigo tirá-lo sozinho. Use um PNG sem fundo (transparente) ou uma foto/scan da assinatura em papel branco, bem iluminado.');
    var G = 12, bg = new Float32Array(G * G);
    for (var gy = 0; gy < G; gy++) for (var gx = 0; gx < G; gx++) {
      var v = []; for (var yy = Math.floor(gy * h / G); yy < Math.floor((gy + 1) * h / G); yy += 2) for (var xx = Math.floor(gx * w / G); xx < Math.floor((gx + 1) * w / G); xx += 2) { var kk = (yy * w + xx) * 4; v.push(lum(d[kk], d[kk + 1], d[kk + 2])); }
      v.sort(function (a, b) { return a - b; }); bg[gy * G + gx] = Math.max(120, v.length ? v[Math.floor(v.length * 0.9)] : fundo);
    }
    var bgEm = function (x, y) { var fx = Math.min(G - 1.001, Math.max(0, (x + 0.5) * G / w - 0.5)), fy = Math.min(G - 1.001, Math.max(0, (y + 0.5) * G / h - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      return (bg[y0 * G + x0] * (1 - tx) + bg[y0 * G + x0 + 1] * tx) * (1 - ty) + (bg[(y0 + 1) * G + x0] * (1 - tx) + bg[(y0 + 1) * G + x0 + 1] * tx) * ty; };
    var norm = new Float32Array(n);
    for (var y2 = 0; y2 < h; y2++) for (var x2 = 0; x2 < w; x2++) { var k3 = y2 * w + x2; norm[k3] = Math.min(1, lum(d[k3 * 4], d[k3 * 4 + 1], d[k3 * 4 + 2]) / bgEm(x2, y2)); }
    var passo = Math.max(1, Math.floor(n / 200000)), amostra = []; for (var s = 0; s < n; s += passo) amostra.push(norm[s]);
    amostra.sort(function (a, b) { return a - b; });
    var escuro = amostra[Math.floor(amostra.length * 0.02)];
    if (escuro > 0.75) throw new Error('Não encontrei traços escuros na imagem. A assinatura precisa estar em tinta escura sobre papel claro.');
    for (var k4 = 0; k4 < n; k4++) { var a = (1 - norm[k4]) / Math.max(0.05, 1 - escuro); alfa[k4] = a < 0.08 ? 0 : Math.min(1, a); }
  }
  // tinta: média das cores dos pixels mais opacos (no máximo 150 de brilho, para não sumir no PDF)
  var r = 0, g = 0, b = 0, soma = 0;
  for (var k5 = 0; k5 < n; k5++) { var al = alfa[k5]; if (al > 0.5) { r += d[k5 * 4]; g += d[k5 * 4 + 1]; b += d[k5 * 4 + 2]; soma++; } }
  tinta = soma ? [r, g, b].map(function (v) { return Math.min(150, Math.round(v / soma)); }) : [0, 0, 0];
  // 3) recorta nas bordas do desenho
  var x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (var y3 = 0; y3 < h; y3++) for (var x3 = 0; x3 < w; x3++) if (alfa[y3 * w + x3] > 0.1) { if (x3 < x0) x0 = x3; if (x3 > x1) x1 = x3; if (y3 < y0) y0 = y3; if (y3 > y1) y1 = y3; }
  if (x1 < 0) throw new Error('A imagem ficou vazia depois de tirar o fundo. Confira se a assinatura está em tinta escura.');
  var pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.02); x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  var nw = x1 - x0 + 1, nh = y1 - y0 + 1, saida = new Uint8Array(nw * nh);
  for (var y4 = 0; y4 < nh; y4++) for (var x4 = 0; x4 < nw; x4++) saida[y4 * nw + x4] = Math.round(alfa[(y4 + y0) * w + x4 + x0] * 255);
  return { alfa: saida, w: nw, h: nh, tinta: tinta, removeuFundo: !jaTransparente };
}
// PNG cinza de 8 bits (só a máscara de transparência), com a cor da tinta num trecho tEXt "ALRP-tinta"
async function pngCinza(alfa, w, h, tinta) {
  var raw = new Uint8Array((w + 1) * h); for (var y = 0; y < h; y++) raw.set(alfa.subarray(y * w, (y + 1) * w), y * (w + 1) + 1);
  var comp = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  var tab = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; tab[n] = c >>> 0; }
  var crc = function (u) { var c = 0xffffffff; for (var i = 0; i < u.length; i++) c = tab[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  var chunk = function (tipo, dados) { var o = new Uint8Array(12 + dados.length), v = new DataView(o.buffer); v.setUint32(0, dados.length); for (var i = 0; i < 4; i++) o[4 + i] = tipo.charCodeAt(i); o.set(dados, 8); v.setUint32(8 + dados.length, crc(o.subarray(4, 8 + dados.length))); return o; };
  var ihdr = new Uint8Array(13), vi = new DataView(ihdr.buffer); vi.setUint32(0, w); vi.setUint32(4, h); ihdr[8] = 8; ihdr[9] = 0;
  var txt = 'ALRP-tinta\\0' + tinta.join(','), tb = new Uint8Array(txt.length); for (var j = 0; j < txt.length; j++) tb[j] = txt.charCodeAt(j);
  var partes = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('tEXt', tb), chunk('IDAT', comp), chunk('IEND', new Uint8Array(0))];
  var tot = partes.reduce(function (a, p) { return a + p.length; }, 0), out = new Uint8Array(tot), pos = 0; partes.forEach(function (p) { out.set(p, pos); pos += p.length; });
  return out;
}
`;

export const PAGINA = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Assinatura para o bot ALRP</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:640px;margin:32px auto;padding:0 16px;color:#1b1b1b}h1{font-size:22px}.caixa{border:2px dashed #888;border-radius:10px;padding:28px;text-align:center;cursor:pointer;background:#fafafa}.caixa.sobre{background:#eef6ff;border-color:#2a6fdb}
.xadrez{background:conic-gradient(#ddd 25%,#fff 0 50%,#ddd 0 75%,#fff 0) 0 0/16px 16px;border:1px solid #ccc;border-radius:8px;padding:12px;margin:12px 0;text-align:center}canvas{max-width:100%}button{font-size:16px;padding:10px 18px;border-radius:8px;border:0;background:#2a6fdb;color:#fff;cursor:pointer}button[disabled]{opacity:.4;cursor:default}.erro{color:#b00020;font-weight:600}.ok{color:#14702a}small{color:#555}</style></head><body>
<h1>Assinatura para o bot</h1>
<p>1) Solte aqui uma foto ou imagem da assinatura (PNG ou JPG, em <b>fundo branco</b> ou <b>transparente</b>). 2) Baixe a "assinatura pronta". 3) No Discord, use <code>/ato</code> (ou <code>/decreto</code>) e anexe esse arquivo na opção <b>assinatura</b>.</p>
<div class="caixa" id="caixa">Clique ou solte a imagem aqui<input id="arq" type="file" accept="image/png,image/jpeg" hidden></div>
<p id="msg"></p><div class="xadrez" id="prev" hidden><canvas id="cv"></canvas></div>
<p><button id="baixar" disabled>Baixar assinatura pronta</button></p>
<p><small>O processamento acontece no seu navegador: a imagem não é enviada a nenhum servidor. A tinta fica escura e o fundo, transparente. Se a assinatura ficar falhada, tire a foto com mais luz, num papel liso e branco.</small></p>
<script>${SCRIPT}
var pronto = null, msg = document.getElementById('msg');
function erro(t) { msg.className = 'erro'; msg.textContent = t; document.getElementById('baixar').disabled = true; document.getElementById('prev').hidden = true; pronto = null; }
async function processa(f) {
  try {
    if (!f) return; if (!/^image\\/(png|jpeg)$/.test(f.type)) return erro('Envie um arquivo PNG ou JPG.'); if (f.size > 15 * 1024 * 1024) return erro('A imagem passa de 15 MB. Envie uma menor.');
    msg.className = ''; msg.textContent = 'Processando...';
    var bmp = await createImageBitmap(f), k = Math.min(1, 1600 / bmp.width), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    var c = document.createElement('canvas'); c.width = w; c.height = h; var cx = c.getContext('2d', { willReadFrequently: true }); cx.drawImage(bmp, 0, 0, w, h);
    var im = cx.getImageData(0, 0, w, h), r = tiraFundo(im.data, w, h);
    // reduz a no máximo 1000 px de largura
    var alfa = r.alfa, rw = r.w, rh = r.h;
    if (rw > 1000) { var f2 = Math.ceil(rw / 1000), nw = Math.floor(rw / f2), nh = Math.floor(rh / f2), a2 = new Uint8Array(nw * nh); for (var y = 0; y < nh; y++) for (var x = 0; x < nw; x++) { var s = 0; for (var dy = 0; dy < f2; dy++) for (var dx = 0; dx < f2; dx++) s += alfa[(y * f2 + dy) * rw + x * f2 + dx]; a2[y * nw + x] = Math.round(s / (f2 * f2)); } alfa = a2; rw = nw; rh = nh; }
    pronto = await pngCinza(alfa, rw, rh, r.tinta);
    var cv = document.getElementById('cv'); cv.width = rw; cv.height = rh; var o = cv.getContext('2d'), id = o.createImageData(rw, rh);
    for (var i = 0; i < rw * rh; i++) { id.data[i * 4] = r.tinta[0]; id.data[i * 4 + 1] = r.tinta[1]; id.data[i * 4 + 2] = r.tinta[2]; id.data[i * 4 + 3] = alfa[i]; } o.putImageData(id, 0, 0);
    document.getElementById('prev').hidden = false; document.getElementById('baixar').disabled = false;
    msg.className = 'ok'; msg.textContent = (r.removeuFundo ? 'Fundo removido. ' : 'A imagem já tinha transparência. ') + 'Confira a prévia abaixo e baixe.';
  } catch (e) { erro(e && e.message ? e.message : 'Não consegui abrir a imagem.'); }
}
var caixa = document.getElementById('caixa'), arq = document.getElementById('arq');
caixa.onclick = function () { arq.click(); }; arq.onchange = function () { processa(arq.files[0]); };
caixa.ondragover = function (e) { e.preventDefault(); caixa.classList.add('sobre'); }; caixa.ondragleave = function () { caixa.classList.remove('sobre'); };
caixa.ondrop = function (e) { e.preventDefault(); caixa.classList.remove('sobre'); processa(e.dataTransfer.files[0]); };
document.getElementById('baixar').onclick = function () { if (!pronto) return; var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([pronto], { type: 'image/png' })); a.download = 'assinatura_pronta.png'; a.click(); };
</script></body></html>`;
