import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeHarness } from './helpers/harness.js';
import { mp3WithTags } from './helpers/id3.js';
import { sanitizeRules, rulesToSql } from '../server/features/insights/rules.js';
import { rangeStart } from '../server/features/insights/service.js';
import { toneOf } from '../server/services/tags.js';

test('reglas: validación por listas blancas', () => {
  assert.throws(() => sanitizeRules({ rules: [{ field: 'raw; DROP', op: 'is', value: 1 }] }), /Campo no válido/);
  assert.throws(() => sanitizeRules({ rules: [{ field: 'bpm', op: 'contains', value: 1 }] }), /Condición/);
  assert.throws(() => sanitizeRules({ rules: [{ field: 'tone', op: 'is', value: 'H' }] }), /Tonalidad/);
  assert.throws(() => sanitizeRules({ rules: [{ field: 'genre', op: 'never' }] }), /Condición/);
  const s = sanitizeRules({ rules: [{ field: 'bpm', op: 'between', value: 132, to: 128 }], sort: 'nada', limit: 5000 });
  assert.deepEqual(s, { match: 'all', rules: [{ field: 'bpm', op: 'between', value: 128, to: 132 }], sort: 'random', limit: 1000 });
  const sql = rulesToSql(sanitizeRules({ rules: [{ field: 'genre', op: 'contains', value: '50%_x' }] }));
  assert.deepEqual(sql.args, ['%50\\%\\_x%']); // el texto nunca entra en el SQL
});

test('tonalidad de la etiqueta y periodos', () => {
  assert.deepEqual(['Am', 'A minor', 'Bbm', '8A', '8B', 'Gb', 'raro'].map(toneOf), ['Am', 'Am', 'A#m', 'Am', 'C', 'F#', '']);
  const now = new Date(2026, 5, 15, 12);
  assert.equal(rangeStart('year', now), new Date(2026, 0, 1).getTime());
  assert.equal(rangeStart('all', now), 0);
});

let h; const ids = {};
before(async () => {
  h = await makeHarness(); await h.login();
  await h.call('POST', '/api/folders', { parent: '/', name: 'Música' });
  const folder = h.catalog.tree.resolve('/Música');
  const songs = [
    ['a.mp3', { title: 'Uno', artist: 'Richie', album: 'DE9', genre: 'Techno', bpm: '130', key: '8A' }],
    ['b.mp3', { title: 'Dos', artist: 'Richie', album: 'DE9', genre: 'Techno' }],
    ['c.mp3', { title: 'Tres', artist: 'Otro', album: 'Casa', genre: 'House' }],
  ];
  for (const [name, tags] of songs) h.tg.addFile({ folder, name, bytes: mp3WithTags(tags) });
  h.tg.addFile({ folder, name: 'b.lrc', bytes: Buffer.from('[00:01.00]Hola\n[00:02.50]Adiós') });
  await h.call('POST', '/api/refresh'); await h.waitSync(); await h.catalog.tagger.promise;
  for (const f of (await h.call('GET', '/api/list?path=/M%C3%BAsica')).json.files) ids[f.name] = f.id;
});
after(() => h.close());

test('análisis: la etiqueta manda; lo medido se guarda y se valida', async () => {
  assert.deepEqual((await h.call('GET', `/api/insights/analysis/${ids['a.mp3']}`)).json.analysis, { bpm: 130, tone: 'Am', gain: 0, measured: 0 });
  assert.equal((await h.call('PUT', `/api/insights/analysis/${ids['b.mp3']}`, { bpm: 300, tone: 'C', loudness: -9, gain: -5 })).res.status, 400);
  const r = await h.call('PUT', `/api/insights/analysis/${ids['b.mp3']}`, { bpm: 127.94, tone: 'F#m', loudness: -9.04, gain: -4.96 });
  assert.deepEqual(r.json.analysis, { bpm: 127.9, tone: 'F#m', gain: -5, measured: 1 });
  const pending = (await h.call('GET', '/api/insights/analysis/pending')).json;
assert.equal(pending.total, 2); assert.equal(pending.done, 1);
  assert.equal((await h.call('PUT', `/api/insights/analysis/${ids['b.lrc']}`, { loudness: -9, gain: 0 })).res.status, 400); // no es una canción
});

test('escuchas: una por minuto como mucho y estadísticas por periodo', async () => {
  assert.equal((await h.call('POST', '/api/insights/plays', { id: ids['a.mp3'] })).json.counted, true);
  assert.equal((await h.call('POST', '/api/insights/plays', { id: ids['a.mp3'] })).json.counted, false);
  h.features.api.insights.play(ids['a.mp3'], Date.now() + 120_000);
  await h.call('POST', '/api/insights/plays', { id: ids['c.mp3'] });
  const s = (await h.call('GET', '/api/insights/stats?range=week')).json;
  assert.equal(s.totals.plays, 3);
  assert.equal(s.tracks[0].id, ids['a.mp3']); assert.equal(s.tracks[0].plays, 2);
  assert.deepEqual(s.artists.map((a) => [a.name, a.plays]), [['Richie', 2], ['Otro', 1]]);
  assert.equal(s.bpm, 130);
  assert.equal((await h.call('GET', '/api/insights/stats?range=siglo')).res.status, 400);
});

test('listas inteligentes: crear, contar, filtrar por BPM, escuchas y género', async () => {
  const bpm = await h.call('POST', '/api/insights/smart/preview', { rules: [{ field: 'bpm', op: 'between', value: 125, to: 131 }], sort: 'bpmDesc' });
  assert.deepEqual(bpm.json.files.map((f) => f.name), ['a.mp3', 'b.mp3']);
  assert.equal(bpm.json.files[0].insight.bpm, 130);
  const never = await h.call('POST', '/api/insights/smart/preview', { rules: [{ field: 'played', op: 'never' }] });
  assert.deepEqual(never.json.files.map((f) => f.name), ['b.mp3']);
  const created = (await h.call('POST', '/api/insights/smart', { name: 'Techno', rules: [{ field: 'genre', op: 'is', value: 'techno' }], sort: 'title' })).json.list;
  assert.equal((await h.call('GET', '/api/insights/smart')).json.lists[0].count, 2);
  const tracks = (await h.call('GET', `/api/insights/smart/${created.id}/tracks`)).json;
  assert.deepEqual(tracks.files.map((f) => f.tags.title), ['Dos', 'Uno']);
  await h.call('PUT', `/api/insights/smart/${created.id}`, { name: 'Más escuchadas', rules: [{ field: 'plays', op: 'gte', value: 1 }], sort: 'plays' });
  assert.deepEqual((await h.call('GET', `/api/insights/smart/${created.id}/tracks`)).json.files.map((f) => f.name), ['a.mp3', 'c.mp3']);
  assert.equal((await h.call('POST', '/api/insights/smart', { name: '', rules: [] })).res.status, 400);
  assert.equal((await h.call('DELETE', `/api/insights/smart/${created.id}`)).json.removed, true);
  assert.equal((await h.call('GET', `/api/insights/smart/${created.id}/tracks`)).res.status, 404);
});

test('letras: un .lrc con el mismo nombre en la carpeta se importa', async () => {
  const r = await h.call('POST', `/api/lyrics/${ids['b.mp3']}/import`);
  assert.equal(r.res.status, 200);
  assert.match(r.json.lyrics.text, /^\[00:01\.00\]Hola/);
  assert.equal((await h.call('POST', `/api/lyrics/${ids['c.mp3']}/import`)).res.status, 404);
});

test('espera de Telegram: 429 con los segundos y mensaje en español; no se insiste mientras dura', async () => {
  const { createFloodGate } = await import('../server/telegram/flood-gate.js');
  let t = 0; let hits = 0;
  const guard = createFloodGate(() => t);
  const sendText = h.tg.sendText;
  h.tg.sendText = () => guard('text', async () => { hits += 1; throw Object.assign(new Error('A wait of 960 seconds is required'), { errorMessage: 'FLOOD', seconds: 960 }); });
  const a = await h.call('POST', '/api/folders', { parent: '/', name: 'Nueva' });
  t = 60_000;
  const b = await h.call('POST', '/api/folders', { parent: '/', name: 'Nueva' });
  h.tg.sendText = sendText;
  assert.equal(a.res.status, 429); assert.equal(a.res.headers.get('retry-after'), '960');
  assert.deepEqual([a.json.code, a.json.retryAfter, b.json.retryAfter, hits], ['FLOOD_WAIT', 960, 900, 1]);
  assert.match(a.json.error, /esperar 16 minutos/);
});
