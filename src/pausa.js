// Pausa/recesso MANUAL do relógio do RP (congelar numa data e retomar depois), sem mexer na regra nem na Tabela de Tempo.
//
// COMO USAR (variáveis em wrangler.jsonc → "vars"; depois do merge o Cloudflare publica sozinho):
//   Congelar:   PAUSED = "true",  FROZEN_AT = "2026-12-09T21:00:00-03:00"
//               → a data de RP fica sempre igual à data calculada para FROZEN_AT. Canal: "⏸・DD/MM/AAAA".
//   Retomar:    PAUSED = "false", FROZEN_AT = (mantém), RESUMED_AT = "aaaa-mm-ddThh:mm:ss-03:00" (o instante em que o RP voltou)
//               → o relógio continua DA DATA CONGELADA a partir de RESUMED_AT: todo o tempo real parado
//                 (de FROZEN_AT até RESUMED_AT) é descontado; não pula para a data que "teria" alcançado.
//               RESUMED_AT no futuro também vale: o relógio fica congelado até lá e volta sozinho.
//   Sem pausa:  apague PAUSED, FROZEN_AT e RESUMED_AT (volta a regra de sempre, sem desconto nenhum).
// Pausas/recessos já cadastrados em dados.js (dias reais) continuam valendo; a parte do tempo parado que cair
// dentro deles não é descontada duas vezes. Só uma pausa manual por vez (após retomar, ela fica registrada nas variáveis).
export const lerPausa = env => {
  const e = env || {}, liga = /^(true|1|sim|yes)$/i.test(String(e.PAUSED ?? '').trim());
  const f = String(e.FROZEN_AT ?? '').trim(), r = String(e.RESUMED_AT ?? '').trim();
  if (!liga && !f && !r) return null;                       // sem pausa manual
  if (!f) throw new Error('Pausa mal configurada: falta FROZEN_AT (ex.: 2026-12-09T21:00:00-03:00)');
  const de = Date.parse(f);
  if (!Number.isFinite(de)) throw new Error('FROZEN_AT inválido: ' + f + ' (use o formato 2026-12-09T21:00:00-03:00)');
  if (liga) return { de, ate: Infinity };                   // congelado até alguém trocar PAUSED para false
  if (!r) throw new Error('PAUSED=false com FROZEN_AT definido: informe RESUMED_AT (instante em que o RP voltou) ou apague FROZEN_AT para desligar a pausa');
  const ate = Date.parse(r);
  if (!Number.isFinite(ate)) throw new Error('RESUMED_AT inválido: ' + r + ' (use o formato 2027-01-03T08:00:00-03:00)');
  if (ate <= de) throw new Error('RESUMED_AT precisa ser depois de FROZEN_AT');
  return { de, ate };
};
