// Escritor de PDF mínimo (só o que o ato usa): páginas A4, texto em Helvetica/Helvetica-Bold, imagens com máscara.
// Escrito à mão, sem biblioteca, porque o plano gratuito da Cloudflare dá só 10 ms de CPU por pedido e uma biblioteca de PDF passa disso.
import { LARGURAS, WINANSI } from './fontes.js';

const enc = new TextEncoder();
export const FONTES = { reg: 'F1', neg: 'F2' };

// Unicode → byte WinAnsi (o que a fonte entende); fora do alfabeto vira "?"; controles saem
// 128 a 159: já é o byte WinAnsi (o texto passou por limpaTexto antes de ser desenhado), então fica como está: sem isso, travessão e aspas curvas viravam "?"
export const byteDe = cp => (cp >= 32 && cp <= 126) || (cp >= 128 && cp <= 255) ? cp : (WINANSI[cp] ?? (cp < 32 || cp === 127 ? -1 : 63));
export const bytesDe = t => { const o = []; for (const c of String(t)) { const b = byteDe(c.codePointAt(0)); if (b >= 0) o.push(b); } return o; };
export const largura = (f, t, s) => { let w = 0; for (const b of bytesDe(t)) w += LARGURAS[f][b - 32] || 0; return w * s / 1000; };
export const limpaTexto = t => String.fromCharCode(...bytesDe(t));   // texto como a fonte vai mostrar (para medir e desenhar)

const hex = bytes => '<' + bytes.map(b => b.toString(16).padStart(2, '0')).join('') + '>';
const n2 = v => (Math.round(v * 100) / 100).toString();

export function novoPdf({ titulo = '', autor = '' } = {}) {
  const objs = [null, null, null, null, null];   // ids 1 (catálogo), 2 (páginas), 3 e 4 (fontes), 5 (info)
  const add = corpo => { objs.push(corpo); return objs.length; };
  const stream = (dict, dados) => { const cab = enc.encode(`<< ${dict} /Length ${dados.length} >>\nstream\n`), fim = enc.encode('\nendstream'), o = new Uint8Array(cab.length + dados.length + fim.length); o.set(cab); o.set(dados, cab.length); o.set(fim, cab.length + dados.length); return o; };
  const imagens = []; const paginas = [];
  objs[2] = enc.encode('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');        // id 3 = F1
  objs[3] = enc.encode('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');   // id 4 = F2
  const info = `<< /Title ${hex(bytesDe(titulo))} /Author ${hex(bytesDe(autor))} /Creator ${hex(bytesDe('Arauto ALRP'))} /Producer ${hex(bytesDe('Arauto ALRP'))} >>`;
  return {
    // Imagem de 8 bits indexada (ou de 1 cor) com máscara cinza. `dados`/`mascara` já vêm comprimidos (Flate com preditor PNG, ou RunLength)
    imagem({ w, h, paleta, dados, filtro = 'FlateDecode', preditor = true, mascara }) {
      const parms = c => `/DecodeParms << /Predictor 15 /Colors 1 /BitsPerComponent 8 /Columns ${c} >>`;   // a máscara é sempre um PNG cinza
      const m = add(stream(`/Type /XObject /Subtype /Image /Width ${mascara.w} /Height ${mascara.h} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode ${parms(mascara.w)}`, mascara.dados));
      const id = add(stream(`/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace [/Indexed /DeviceRGB ${paleta.length / 3 - 1} ${hex(Array.from(paleta))}] /BitsPerComponent 8 /Filter /${filtro} ${preditor ? parms(w) : ''} /SMask ${m} 0 R`, dados));
      imagens.push(id); return { id, nome: 'Im' + imagens.length };
    },
    pagina(ops, usadas) {   // ops: operadores do conteúdo (texto); usadas: imagens desenhadas nesta página
      const c = add(stream('', enc.encode(ops.join('\n'))));
      paginas.push(add(enc.encode(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << ${[...usadas].map(i => `/${i.nome} ${i.id} 0 R`).join(' ')} >> >> /Contents ${c} 0 R >>`)));
    },
    get numPaginas() { return paginas.length; },
    salva() {
      objs[0] = enc.encode('<< /Type /Catalog /Pages 2 0 R >>'); objs[1] = enc.encode(`<< /Type /Pages /Count ${paginas.length} /Kids [${paginas.map(p => p + ' 0 R').join(' ')}] >>`); objs[4] = enc.encode(info);
      const pedacos = [enc.encode('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')], desl = []; let pos = pedacos[0].length;
      objs.forEach((o, k) => { const cab = enc.encode(`${k + 1} 0 obj\n`), fim = enc.encode('\nendobj\n'); desl.push(pos); pedacos.push(cab, o, fim); pos += cab.length + o.length + fim.length; });
      let xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + desl.map(d => String(d).padStart(10, '0') + ' 00000 n \n').join('');
      xref += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${pos}\n%%EOF\n`;
      pedacos.push(enc.encode(xref));
      const total = pedacos.reduce((a, p) => a + p.length, 0), out = new Uint8Array(total); let o = 0; for (const p of pedacos) { out.set(p, o); o += p.length; }
      return out;
    },
  };
}
export const ops = {
  texto: (x, y, txt, tam, fonte, cor) => `BT ${cor.map(n2).join(' ')} rg /${FONTES[fonte]} ${n2(tam)} Tf ${n2(x)} ${n2(y)} Td ${hex(bytesDe(txt))} Tj ET`,
  imagem: (nome, x, y, w, h) => `q ${n2(w)} 0 0 ${n2(h)} ${n2(x)} ${n2(y)} cm /${nome} Do Q`,
  linha: (x1, y1, x2, y2, w = 0.6) => `q ${n2(w)} w 0 0 0 RG ${n2(x1)} ${n2(y1)} m ${n2(x2)} ${n2(y2)} l S Q`,   // traço da assinatura
};
