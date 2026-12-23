import test from 'node:test';
import assert from 'node:assert/strict';
import { nomeDoCanal, atualizaCanal } from '../src/index.js';

const t = s => Date.parse(s + '-03:00');
test('nome do canal: data normal', () => assert.equal(nomeDoCanal(t('2026-12-05T13:15:56')), '⏳・06/11/2005'));
test('nome do canal: pausa', () => assert.equal(nomeDoCanal(t('2026-11-15T10:00:00')), '⏸・Tempo parado'));
test('nome do canal: recesso', () => assert.match(nomeDoCanal(t('2026-12-24T10:00:00')), /\(recesso\)$/));
test('nome cabe no limite do Discord (100)', () => assert.ok(nomeDoCanal(t('2026-12-05T13:00:00')).length <= 100));

const simula = (nomeAtual, log) => async (url, op = {}) => { log.push([op.method || 'GET', url, op.body]); return op.method === 'PATCH' ? new Response('{}', { status: 200 }) : new Response(JSON.stringify({ name: nomeAtual }), { status: 200 }); };
const env = { DISCORD_BOT_TOKEN: 'x', CANAL_RELOGIO_ID: '123' };
test('troca o nome quando mudou', async () => { const log = []; const r = await atualizaCanal(env, t('2026-12-05T13:30:00'), simula('⏳ antigo', log)); assert.equal(r.mudou, true); assert.equal(log[1][0], 'PATCH'); assert.deepEqual(JSON.parse(log[1][2]), { name: r.nome }); });
test('não chama o Discord de novo quando já está certo', async () => { const log = []; const n = nomeDoCanal(t('2026-12-05T13:30:00')); const r = await atualizaCanal(env, t('2026-12-05T13:30:00'), simula(n, log)); assert.equal(r.mudou, false); assert.equal(log.length, 1); });
test('erro claro sem segredos', async () => assert.rejects(() => atualizaCanal({}, 0, async () => {}), /Faltam os segredos/));
test('erro do Discord vira exceção', async () => assert.rejects(() => atualizaCanal(env, 0, async () => new Response('Missing Access', { status: 403 })), /403/));

import app from '../src/index.js';
test('/atualizar mostra erro com dica quando o Discord nega', async () => {
  const f0 = globalThis.fetch; globalThis.fetch = async () => new Response('Missing Access', { status: 403 });
  try { const r = await app.fetch(new Request('https://x/atualizar'), env); const t = await r.text(); assert.match(t, /ERRO/); assert.match(t, /Gerenciar canais/); } finally { globalThis.fetch = f0; }
});
test('página inicial não mexe no Discord', async () => { const r = await app.fetch(new Request('https://x/'), env); assert.match(await r.text(), /no ar/); });

test('/data-rp: devolve a data do RP em JSON (congelada, vem da pausa manual)', async () => {
  const { default: w } = await import('../src/index.js');
  const r = await w.fetch(new Request('https://x/data-rp'), { PAUSED: 'true', FROZEN_AT: '2026-12-09T21:00:00-03:00' }, {});
  const j = await r.json();
  assert.equal(r.status, 200); assert.equal(j.tipo, 'congelado'); assert.match(j.data, /^\d\d\/\d\d\/\d{4}$/);
  const ruim = await w.fetch(new Request('https://x/data-rp'), { PAUSED: 'true' }, {});
  assert.equal(ruim.status, 500);
});
