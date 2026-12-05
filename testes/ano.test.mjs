import test from 'node:test';
import assert from 'node:assert/strict';
import { nomeDoCanalAno, atualizaCanalAno } from '../src/ano.js';
import { dataRP } from '../src/tempo.js';

const t = s => Date.parse(s + '-03:00');
const env = { DISCORD_BOT_TOKEN: 'x', CANAL_ANO_ID: 'A1' };
const simula = (nomeAtual, log) => async (url, op = {}) => { log.push([op.method || 'GET', url, op.body]); return op.method === 'PATCH' ? new Response('{}') : new Response(JSON.stringify({ name: nomeAtual })); };

test('nome usa o ano do RP', () => { const a = dataRP(t('2026-12-05T13:15:56')).ano; assert.equal(nomeDoCanalAno(t('2026-12-05T13:15:56')), '🪪・registro-' + a); assert.equal(a, 2005); });
test('o nome muda quando o ano vira', () => {
  const ini = t('2026-11-01T12:00:00'); let ant = nomeDoCanalAno(ini), mudou = [];
  for (let ms = ini; ms < t('2027-01-20T00:00:00'); ms += 30 * 60e3) { const n = nomeDoCanalAno(ms); if (n && n !== ant) { mudou.push(n); ant = n; } }
  assert.ok(mudou.length >= 1 && mudou.every(n => /^🪪・registro-\d{4}$/.test(n)));
});
test('em pausa o nome não muda', () => assert.equal(nomeDoCanalAno(t('2026-11-15T10:00:00')), null));
test('em recesso mantém o último ano', () => assert.match(nomeDoCanalAno(t('2026-12-24T10:00:00')), /registro-\d{4}$/));
test('sem CANAL_ANO_ID fica desligado e não chama o Discord', async () => { const log = []; const r = await atualizaCanalAno({ DISCORD_BOT_TOKEN: 'x' }, 0, simula('', log)); assert.equal(r.pulou, true); assert.equal(log.length, 0); });
test('renomeia quando o ano mudou', async () => { const log = []; const r = await atualizaCanalAno(env, t('2026-12-05T13:30:00'), simula('🪪・registro-2004', log)); assert.equal(r.mudou, true); assert.equal(log[1][0], 'PATCH'); assert.deepEqual(JSON.parse(log[1][2]), { name: r.nome }); });
test('não chama o Discord de novo quando já está certo', async () => { const log = []; const n = nomeDoCanalAno(t('2026-12-05T13:30:00')); const r = await atualizaCanalAno(env, t('2026-12-05T13:30:00'), simula(n, log)); assert.equal(r.mudou, false); assert.equal(log.length, 1); });
test('em pausa não chama o Discord', async () => { const log = []; const r = await atualizaCanalAno(env, t('2026-11-15T10:00:00'), simula('x', log)); assert.equal(r.mudou, false); assert.equal(log.length, 0); });
test('erro do Discord vira exceção', async () => assert.rejects(() => atualizaCanalAno(env, t('2026-12-05T13:30:00'), async () => new Response(JSON.stringify({ message: 'Missing Access' }), { status: 403 })), /403/));
