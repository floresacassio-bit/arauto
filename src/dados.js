// ============================================================================
//  DADOS DA TABELA DE TEMPO DO RP — é AQUI que se atualiza todo mês.
//  A regra de cálculo fica em tempo.js e não muda. Aqui ficam só os fatos:
//  quando o RP começou, quando houve pausa, quando houve recesso e quantos
//  dias reais cada ano de RP ocupa.
// ============================================================================

// 1º dia real de jogo (01/01/2002 de RP, 00:00) e o ano em que o RP começou
export const INICIO = '2026-11-01';
export const ANO_INICIAL = 2002;

// Pausas (o servidor ficou parado): [primeiro dia, último dia], datas REAIS, inclusive.
// Nesses dias o tempo do RP não anda. Cada pausa nova entra como mais uma linha.
export const PAUSAS = [
  ['2026-11-08', '2026-11-29'],
];

// Recessos (fim de ano): também não contam dia de jogo; a data de RP fica congelada
// no último instante do dia anterior ao recesso. [primeiro dia, último dia], datas REAIS.
export const RECESSOS = [
  ['2026-12-20', '2026-12-29'],   // encurtado: o RP voltou em 30/12/2026 às 21:00 (RESUMED_AT em wrangler.jsonc)
];

// Dias reais que cada ano de RP ocupa, quando foge do padrão.
// Padrão (confirmado até a tabela de dezembro/2026): a partir de 2004, ano par = 4 dias e ano ímpar = 3.
export const DIAS_ANO = { 2002: 3, 2003: 3 };

// Até que mês a regra foi conferida contra a tabela oficial (aparece no rodapé do site)
export const CONFERIDA_ATE = 'dezembro de 2026';
