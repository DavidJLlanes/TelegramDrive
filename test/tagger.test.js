import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeHarness } from './helpers/harness.js';
import { mp3WithTags } from './helpers/id3.js';

let h; let Tagger;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tagged = (id) => h.db.stmt('SELECT tagged FROM files WHERE msg_id = ?').get(id).tagged;

before(async () => {
  h = await makeHarness();
  await h.login();
  ({ Tagger } = await import('../server/services/tagger.js'));
});
after(() => h.close());

async function addSongs(names) {
  const root = h.catalog.tree.resolve('/');
  const added = names.map((n) => h.tg.addFile({ folder: root, name: `${n}.mp3`, bytes: mp3WithTags({ title: n, artist: 'Grupo', album: 'Disco' }) }));
  await h.call('POST', '/api/refresh');
  await h.waitSync();
  await h.catalog.tagger.promise;
  return added.map((f) => f.id);
}

test('si Telegram falla, la lectura se pausa y se reintenta sola (antes esperaba a otra subida o sincronización)', async () => {
  const ids = await addSongs(['r1', 'r2']);
  h.db.stmt(`UPDATE files SET tagged = 0 WHERE msg_id IN (${ids.join(',')})`).run();
  let down = true;
  const tg = { getMessage: async (id) => { if (down) throw new Error('FLOOD_WAIT'); return h.tg.getMessage(id); }, readRange: (...a) => h.tg.readRange(...a) };
  const tagger = new Tagger({ tg, files: h.catalog.repo, retryDelays: [30] });
  await tagger.kick();
  assert.equal(tagged(ids[0]), 0);
  assert.ok(tagger.state().retryAt, 'queda un reintento programado');
  down = false;
  await sleep(80);
  await tagger.promise;
  assert.deepEqual(ids.map(tagged), [1, 1]);
  tagger.stop();
});

test('una canción que falla siempre no impide leer las demás', async () => {
  const ids = await addSongs(['ok', 'b1', 'b2', 'b3', 'b4', 'b5', 'b6']);
  h.db.stmt(`UPDATE files SET tagged = 0 WHERE msg_id IN (${ids.join(',')})`).run();
  const order = [...ids].sort((a, b) => b - a);
  const bad = new Set(order.slice(0, 6)); // las seis primeras en leerse (van de la más nueva a la más antigua)
  const tg = { getMessage: async (id) => { if (bad.has(id)) throw new Error('roto'); return h.tg.getMessage(id); }, readRange: (...a) => h.tg.readRange(...a) };
  const tagger = new Tagger({ tg, files: h.catalog.repo, retryDelays: [5] });
  for (let i = 0; i < 20 && tagged(order[6]) === 0; i += 1) { await tagger.kick(); await sleep(15); }
  await tagger.promise;
  assert.equal(tagged(order[6]), 1);
  tagger.stop();
});
