// Lê um PNG só por fora (cabeçalho, paleta e os dados comprimidos), sem decodificar os pixels.
// O PDF aceita esses mesmos dados comprimidos (Flate com preditor PNG), então a imagem entra no PDF quase sem custo de CPU.
// base64 → bytes com laço simples (Uint8Array.from com função é umas 20 vezes mais lento); o resultado fica em cache no isolate
const cache = new Map();
export const deBase64 = s => { let r = cache.get(s); if (r) return r; const bin = atob(s); r = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) r[i] = bin.charCodeAt(i); if (cache.size < 8) cache.set(s, r); return r; };
export function pngCru(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (v.getUint32(0) !== 0x89504e47) throw new Error('PNG inválido');
  let p = 8, w = 0, h = 0, depth = 0, cor = 0, entrelacado = 0, plte = null; const idat = [], texto = {};
  while (p + 8 <= bytes.length) {
    const n = v.getUint32(p), t = String.fromCharCode(bytes[p + 4], bytes[p + 5], bytes[p + 6], bytes[p + 7]), d = bytes.subarray(p + 8, p + 8 + n);
    if (t === 'IHDR') { w = v.getUint32(p + 8); h = v.getUint32(p + 12); depth = bytes[p + 16]; cor = bytes[p + 17]; entrelacado = bytes[p + 20]; }
    else if (t === 'tEXt') { const z = d.indexOf(0); if (z > 0) texto[String.fromCharCode(...d.subarray(0, z))] = String.fromCharCode(...d.subarray(z + 1)); }
    else if (t === 'PLTE') plte = d;
    else if (t === 'IDAT') idat.push(d);
    else if (t === 'IEND') break;
    p += 12 + n;
  }
  const total = idat.reduce((a, x) => a + x.length, 0), dados = new Uint8Array(total); let o = 0; for (const x of idat) { dados.set(x, o); o += x.length; }
  return { w, h, depth, cor, entrelacado, plte, dados, texto };
}
