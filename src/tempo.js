// Regra de cálculo da Tabela de Tempo do RP: uma data exata de RP a cada 30 minutos reais.
// Não mexa aqui para uma atualização mensal: os dados (pausas, recessos, anos) ficam em dados.js.
import { INICIO, ANO_INICIAL, PAUSAS, RECESSOS, DIAS_ANO } from './dados.js';

export const diasDoAno = a => DIAS_ANO[a] || (a % 2 === 0 ? 4 : 3);
const bissexto = a => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;
const MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const NOMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const p2 = n => String(n).padStart(2, '0');
const dia0 = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5; // dias desde 1970 de um "aaaa-mm-dd"
const diaStr = n => new Date(n * 864e5).toISOString().slice(0, 10);

// Data e hora de Brasília (UTC−3, sem horário de verão) de um instante em milissegundos
export const brasilia = ms => { const d = new Date(ms - 3 * 36e5); return { dia: d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()), h: d.getUTCHours(), m: d.getUTCMinutes() }; };

const PARADAS = [...PAUSAS, ...RECESSOS].sort((x, y) => (x[0] < y[0] ? -1 : 1)); // dias em que o contador de dias de jogo não anda

// ---- Pausa manual por INSTANTE (ver pausa.js): { de, ate } em ms, ate = Infinity enquanto o RP não retomou. ----
// Entre `de` e `ate` a data fica congelada na data de `de`. Depois de `ate`, o relógio continua dali:
// o tempo real parado é descontado, EXCETO a parte que já cairia em PAUSAS/RECESSOS (essa já não contava; não se desconta duas vezes).
const BRT = 3 * 36e5;
const descontoMin = (ms, ex) => {
  if (!ex || !(ms > ex.de)) return 0;
  const fim = Math.min(ms, ex.ate);
  let t = fim - ex.de;
  for (const [a, b] of PARADAS) { const o = Math.min(fim, (dia0(b) + 1) * 864e5 + BRT) - Math.max(ex.de, dia0(a) * 864e5 + BRT); if (o > 0) t -= o; }
  return Math.floor(t / 6e4);
};

const emRecesso = dia => { for (const [a, b] of RECESSOS) if (dia >= a && dia <= b) return { de: a, ate: b, retoma: diaStr(dia0(b) + 1) }; return null; };

// Número do dia de jogo (0 = primeiro dia); null se for dia de pausa ou anterior ao início
const diaDeJogo = dia => {
  let g = dia0(dia) - dia0(INICIO);
  if (g < 0) return null;
  for (const [a, b] of PARADAS) {
    const ia = dia0(a), ib = dia0(b), x = dia0(dia);
    if (x >= ia && x <= ib) return null;
    if (x > ib) g -= ib - ia + 1;
  }
  return g;
};

const calcula = (dia, h, m, desc = 0) => {
  let g = diaDeJogo(dia);
  if (g === null) return null;
  if (desc) { const t = g * 1440 + h * 60 + m - desc; if (t < 0) return null; g = Math.floor(t / 1440); h = Math.floor((t % 1440) / 60); m = t % 60; }
  let ano = ANO_INICIAL, resto = g;
  while (resto >= diasDoAno(ano)) { resto -= diasDoAno(ano); ano++; }
  const n = diasDoAno(ano) * 48, k = resto * 48 + h * 2 + (m >= 30 ? 1 : 0);
  let doy = Math.floor(k * (bissexto(ano) ? 366 : 365) / n) + 1, mes = 0;
  const mm = MES.slice(); if (bissexto(ano)) mm[1] = 29;
  while (doy > mm[mes]) { doy -= mm[mes]; mes++; }
  return { ano, mes: mes + 1, dia: doy };
};

// Data de RP de um instante (ms): { ano, mes, dia, recesso?, retoma? } ou null durante pausas / antes do início
// `ex` (opcional) é a pausa manual { de, ate }; sem ela o cálculo é exatamente o de sempre.
export const dataRP = (ms, ex) => {
  if (!Number.isFinite(ms)) return null;
  if (ex && ms >= ex.de && ms < ex.ate) { const { dia, h, m } = brasilia(ex.de); return calcula(dia, h, m); }   // congelado na data do instante `de`
  const { dia, h, m } = brasilia(ms), rec = emRecesso(dia);
  if (rec) { const ini = dia0(rec.de) * 864e5 + BRT - 30 * 60e3; const base = calcula(diaStr(dia0(rec.de) - 1), 23, 30, descontoMin(ini, ex)); return base && { ...base, recesso: true, retoma: rec.retoma }; }
  return calcula(dia, h, m, descontoMin(ms, ex));
};

// Próximo dia real em que o tempo volta a andar, se o instante cair numa pausa ("aaaa-mm-dd"); null se não houver
const retomaDaPausa = dia => { for (const [a, b] of PAUSAS) if (dia >= a && dia <= b) return diaStr(dia0(b) + 1); return null; };

// O que o site mostra: 'normal' | 'recesso' | 'pausa' | 'antes'
export const estado = (ms, ex) => {
  const r = dataRP(ms, ex), { dia } = brasilia(ms);
  if (r && ex && ms >= ex.de && ms < ex.ate) return { tipo: 'congelado', data: r, retoma: Number.isFinite(ex.ate) ? brasilia(ex.ate).dia : null };
  if (r) return r.recesso ? { tipo: 'recesso', data: r, retoma: r.retoma } : { tipo: 'normal', data: r };
  if (dia < INICIO) return { tipo: 'antes', data: null, retoma: INICIO };
  return { tipo: 'pausa', data: null, retoma: retomaDaPausa(dia) };
};

// Milissegundos até a próxima virada de meia hora (a data de RP só muda aí)
export const msAteProxima = ms => 30 * 60e3 - (ms % (30 * 60e3));

export const fmtRP = r => r ? p2(r.dia) + '/' + p2(r.mes) + '/' + r.ano : '';
export const extensoRP = r => r ? r.dia + (r.dia === 1 ? 'º' : '') + ' de ' + NOMES[r.mes - 1] + ' de ' + r.ano : '';
export const dataReal = d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '';
