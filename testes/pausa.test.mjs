import test from 'node:test';
import assert from 'node:assert/strict';
import { nomeDoCanal, atualizaCanal } from '../src/index.js';
import { nomeDoCanalAno, atualizaCanalAno } from '../src/ano.js';
import { lerPausa } from '../src/pausa.js';
import { dataRP, fmtRP } from '../src/tempo.js';

const t = s => Date.parse(s + '-03:00');
const PAUSA = { PAUSED: 'true', FROZEN_AT: '2026-12-09T21:00:00-03:00' };
const base = '⏸・20/12/2006';

test('sem variáveis de pausa nada muda', () => { assert.equal(lerPausa({}), null); assert.equal(nomeDoCanal(t('2026-12-05T13:30:00'), {}), nomeDoCanal(t('2026-12-05T13:30:00'))); });
test('data de RP em 09/12/2026 21:00 é 20/12/2006 pela regra de sempre', () => assert.equal(fmtRP(dataRP(t('2026-12-09T21:00:00'))), '20/12/2006'));
test('PAUSED=true: nome congelado, a qualquer hora (inclusive no recesso e depois)', () => {
  for (const q of ['2026-12-09T21:00:00', '2026-12-09T21:30:00', '2026-12-12T03:00:00', '2026-12-24T10:00:00', '2027-01-20T10:00:00', '2027-06-01T10:00:00']) assert.equal(nomeDoCanal(t(q), PAUSA), base, q);
});
test('PAUSED=true: canal do ano congela em registro-2006', () => assert.equal(nomeDoCanalAno(t('2026-12-24T10:00:00'), PAUSA), '🪪・registro-2006'));
test('FROZEN_AT em outro fuso vale o mesmo instante', () => assert.equal(nomeDoCanal(t('2026-12-24T10:00:00'), { PAUSED: 'TRUE', FROZEN_AT: '2026-12-10T00:00:00Z' }), base));
test('antes de FROZEN_AT a regra segue igual', () => assert.equal(nomeDoCanal(t('2026-12-05T13:30:00'), PAUSA), nomeDoCanal(t('2026-12-05T13:30:00'))));

test('retomada: no instante RESUMED_AT continua da data congelada, sem pular', () => {
  const env = { PAUSED: 'false', FROZEN_AT: PAUSA.FROZEN_AT, RESUMED_AT: '2027-01-03T08:00:00-03:00' };
  assert.equal(nomeDoCanal(t('2027-01-03T07:59:00'), env), base);            // ainda congelado
  assert.equal(nomeDoCanal(t('2027-01-03T08:00:00'), env), '⏳・20/12/2006');  // volta exatamente de onde parou
});
test('retomada: depois anda no ritmo normal (30 min reais = 1 passo da regra)', () => {
  const env = { PAUSED: 'false', FROZEN_AT: PAUSA.FROZEN_AT, RESUMED_AT: '2027-01-03T08:00:00-03:00' };
  // a regra normal vai de 20/12/2006 (09/12 21:00) para 22/12/2006 em 09/12 21:30; a retomada deve repetir isso 30 min depois de RESUMED_AT
  assert.equal(nomeDoCanal(t('2027-01-03T08:30:00'), env), nomeDoCanal(t('2026-12-09T21:30:00')));
  assert.equal(nomeDoCanal(t('2027-01-03T14:00:00'), env), nomeDoCanal(t('2026-12-10T03:00:00')));
  assert.equal(nomeDoCanal(t('2027-01-04T08:00:00'), env), nomeDoCanal(t('2026-12-10T21:00:00')));
});
test('retomada real (30/12/2026 às 21:00): o recesso 20–29/12 dentro da pausa não desconta duas vezes', () => {
  const env = { PAUSED: 'false', FROZEN_AT: PAUSA.FROZEN_AT, RESUMED_AT: '2026-12-30T21:00:00-03:00' };
  assert.equal(nomeDoCanal(t('2026-12-30T20:59:00'), env), base);            // até 21:00 continua congelado
  assert.equal(nomeDoCanal(t('2026-12-30T21:00:00'), env), '⏳・20/12/2006');
  // janeiro repete dezembro deslocado 21 dias, linha por linha
  for (const [q, d] of [['2026-12-30T21:30:00', '2026-12-09T21:30:00'], ['2026-12-30T23:30:00', '2026-12-09T23:30:00'], ['2026-12-31T00:00:00', '2026-12-10T00:00:00'],
    ['2027-01-01T13:00:00', '2026-12-11T13:00:00'], ['2027-01-04T10:00:00', '2026-12-14T10:00:00'], ['2027-01-08T20:00:00', '2026-12-18T20:00:00'], ['2027-01-09T23:30:00', '2026-12-19T23:30:00']])
    assert.equal(nomeDoCanal(t(q), env), nomeDoCanal(t(d)), q);
  assert.equal(fmtRP(dataRP(t('2026-12-30T23:30:00'), lerPausa(env))), '30/12/2006');
  assert.equal(fmtRP(dataRP(t('2026-12-31T00:00:00'), lerPausa(env))), '01/01/2007');
  assert.equal(nomeDoCanalAno(t('2026-12-31T00:00:00'), env), '🪪・registro-2007');
  assert.equal(fmtRP(dataRP(t('2027-01-10T00:00:00'), lerPausa(env))), '01/01/2010');
});
test('retomada marcada para o futuro: fica congelado até lá', () => {
  const env = { PAUSED: 'false', FROZEN_AT: PAUSA.FROZEN_AT, RESUMED_AT: '2027-03-01T12:00:00-03:00' };
  assert.equal(nomeDoCanal(t('2027-02-01T12:00:00'), env), base);
  assert.equal(nomeDoCanal(t('2027-03-01T12:00:00'), env), '⏳・20/12/2006');
});
test('configuração inválida dá erro claro (e não renomeia nada)', async () => {
  assert.throws(() => lerPausa({ PAUSED: 'true' }), /FROZEN_AT/);
  assert.throws(() => lerPausa({ PAUSED: 'true', FROZEN_AT: 'ontem' }), /inválido/);
  assert.throws(() => lerPausa({ PAUSED: 'false', FROZEN_AT: PAUSA.FROZEN_AT }), /RESUMED_AT/);
  assert.throws(() => lerPausa({ PAUSED: 'false', FROZEN_AT: PAUSA.FROZEN_AT, RESUMED_AT: '2026-12-01T00:00:00-03:00' }), /depois/);
  const log = []; await assert.rejects(() => atualizaCanal({ DISCORD_BOT_TOKEN: 'x', CANAL_RELOGIO_ID: '1', PAUSED: 'true' }, 0, async (u, o) => { log.push(o); return new Response('{}'); }), /FROZEN_AT/);
  assert.equal(log.length, 0);
});

const simula = (nomeAtual, log) => async (url, op = {}) => { log.push([op.method || 'GET', url, op.body]); return op.method === 'PATCH' ? new Response('{}', { status: 200 }) : new Response(JSON.stringify({ name: nomeAtual }), { status: 200 }); };
test('cron durante a pausa: renomeia uma vez e depois não chama o PATCH de novo', async () => {
  const env = { DISCORD_BOT_TOKEN: 'x', CANAL_RELOGIO_ID: '1', CANAL_ANO_ID: '2', ...PAUSA };
  let log = []; let r = await atualizaCanal(env, t('2026-12-20T12:00:00'), simula('⏳・29/12/2009 (recesso)', log));
  assert.equal(r.mudou, true); assert.equal(r.nome, base); assert.deepEqual(log.map(l => l[0]), ['GET', 'PATCH']); assert.deepEqual(JSON.parse(log[1][2]), { name: base });
  log = []; r = await atualizaCanal(env, t('2026-12-20T12:30:00'), simula(base, log));
  assert.equal(r.mudou, false); assert.deepEqual(log.map(l => l[0]), ['GET']);
  log = []; r = await atualizaCanalAno(env, t('2026-12-20T12:00:00'), simula('🪪・registro-2009', log));
  assert.equal(r.mudou, true); assert.equal(r.nome, '🪪・registro-2006');
  log = []; r = await atualizaCanalAno(env, t('2026-12-20T12:30:00'), simula('🪪・registro-2006', log));
  assert.equal(r.mudou, false); assert.deepEqual(log.map(l => l[0]), ['GET']);
});
