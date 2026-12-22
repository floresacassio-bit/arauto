// Confere a "assinatura pronta" (gerada pela página /assinatura) que o jogador anexou no comando.
// Só valida o cabeçalho do PNG: o Worker não decodifica imagem (limite de CPU do plano gratuito).
import { pngCru } from './pngcru.js';

export class ErroAssinatura extends Error {}
export const MAX_BYTES = 1.5 * 1024 * 1024;
const COMO = origem => `Abra ${origem}/assinatura, solte a imagem lá (PNG ou JPG, em fundo branco ou transparente), baixe a "assinatura pronta" e anexe esse arquivo aqui.`;

export function validaAssinaturaPronta(bytes, origem = '') {
  if (!bytes || bytes.length < 60 || bytes.length > MAX_BYTES) throw new ErroAssinatura(bytes && bytes.length > MAX_BYTES ? 'O arquivo da assinatura é grande demais. ' + COMO(origem) : 'Arquivo de assinatura inválido. ' + COMO(origem));
  let m; try { if (bytes[0] !== 0x89 || bytes[1] !== 0x50) throw 0; m = pngCru(bytes); } catch { throw new ErroAssinatura('Esse arquivo não é uma assinatura pronta. ' + COMO(origem)); }
  const t = /^(\d{1,3}),(\d{1,3}),(\d{1,3})$/.exec(m.texto['ALRP-tinta'] || '');
  if (m.cor !== 0 || m.depth !== 8 || m.entrelacado !== 0 || !t) throw new ErroAssinatura('Essa imagem ainda não está no formato do bot (o bot não consegue tirar o fundo de uma imagem sozinho). ' + COMO(origem));
  if (m.w < 20 || m.h < 8 || m.w > 3000 || m.h > 3000) throw new ErroAssinatura('A assinatura tem tamanho estranho (' + m.w + 'x' + m.h + '). ' + COMO(origem));
  const tinta = [+t[1], +t[2], +t[3]].map(v => Math.min(150, v));
  return { alfaPng: bytes, tinta, w: m.w, h: m.h };
}
