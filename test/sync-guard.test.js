import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeHarness } from './helpers/harness.js';

let h; let call;
before(async () => {
  h = await makeHarness(); call = h.call; await h.login();
  const root = h.catalog.tree.resolve('/');
  for (let n = 1; n <= 60; n += 1) h.tg.addFile({ folder: root, name: `pista ${n}.mp3` });
  await call('POST', '/api/refresh'); await h.waitSync();
});
after(() => h.close());

const files = async () => (await call('GET', '/api/stats')).json;
const mediaIds = () => [...h.tg.messages.values()].filter((m) => m.media).map((m) => m.id);

test('borrar pocos elementos desde Telegram se refleja sin pedir confirmación', async () => {
  mediaIds().slice(0, 3).forEach((id) => h.tg.messages.delete(id));
  await call('POST', '/api/refresh'); await h.waitSync();
  const s = await files();
  assert.equal(s.files, 57);
  assert.equal(s.sync.pruneBlocked, null);
});

test('si Telegram "pierde" más de la mitad (búsqueda incompleta), no se poda hasta que el usuario lo confirma', async () => {
  const gone = mediaIds().slice(0, 40);
  gone.forEach((id) => h.tg.messages.delete(id));
  await call('POST', '/api/refresh'); await h.waitSync();
  const blocked = await files();
  assert.equal(blocked.files, 57, 'el índice no se toca');
  assert.deepEqual(blocked.sync.pruneBlocked, { stale: 40, known: 57 });
  assert.equal((await call('POST', '/api/refresh', { confirmPrune: 'sí' })).res.status, 202); // solo vale `true`
  await h.waitSync();
  assert.ok((await files()).sync.pruneBlocked);
  await call('POST', '/api/refresh', { confirmPrune: true }); await h.waitSync();
  const done = await files();
  assert.equal(done.files, 17);
  assert.equal(done.sync.pruneBlocked, null);
});

test('carpetas que Telegram no devuelve pero siguen teniendo archivos: se conservan; las vacías se podan', async () => {
  await call('POST', '/api/folders', { parent: '/', name: 'Música' });
  await call('POST', '/api/folders', { parent: '/Música', name: 'CD1' });
  await call('POST', '/api/folders', { parent: '/', name: 'Sin nada' });
  h.tg.addFile({ folder: h.catalog.tree.resolve('/Música/CD1'), name: 'dentro.mp3' });
  await call('POST', '/api/refresh'); await h.waitSync();
  [...h.tg.messages.values()].filter((m) => !m.media).forEach((m) => h.tg.messages.delete(m.id)); // la búsqueda «pierde» las carpetas
  await call('POST', '/api/refresh'); await h.waitSync();
  assert.deepEqual((await call('GET', '/api/list?path=/')).json.folders.map((f) => f.name), ['Música']);
  assert.equal((await call('GET', '/api/list?path=/M%C3%BAsica/CD1')).json.files.length, 1);
});

test('una lectura cortada (como el tope de 10.000 del buscador) no quita nada: cada baja se comprueba por su id', async () => {
  await call('POST', '/api/refresh'); await h.waitSync();
  const before = await files();
  const real = h.tg.iterAll;
  h.tg.iterAll = async function* (o) { let n = 0; for await (const m of real.call(h.tg, o)) { if (n >= 10) return; n += 1; yield m; } };
  await call('POST', '/api/refresh', { confirmPrune: true }); await h.waitSync(); // ni siquiera confirmando
  const s = await files();
  assert.deepEqual([s.files, s.folders, s.sync.scanned, s.sync.pruneBlocked], [before.files, before.folders, 10, null]);
  h.tg.iterAll = async function* () { /* no llega nada */ };
  await call('POST', '/api/refresh', { confirmPrune: true }); await h.waitSync();
  assert.equal((await files()).files, before.files);
  h.tg.iterAll = real;
});

test('si falla la comprobación por id, no se quita nada', async () => {
  const before = await files();
  const real = h.tg.existing;
  h.tg.messages.delete(mediaIds()[0]);
  h.tg.existing = async () => { throw new Error('sin conexión'); };
  await call('POST', '/api/refresh'); await h.waitSync();
  assert.equal((await files()).files, before.files);
  h.tg.existing = real;
  await call('POST', '/api/refresh'); await h.waitSync();
  assert.equal((await files()).files, before.files - 1);
  assert.ok(fs.readdirSync(path.join(h.dataDir, 'index-backups')).length >= 1); // copia previa del índice
});

test('bajas que se aceptan sin preguntar: pocas, y nunca más de 100', async () => {
  const { maxSilent } = await import('../server/services/index-pruner.js');
  assert.deepEqual([10, 60, 1000, 18_665].map(maxSilent), [Infinity, 5, 50, 100]);
});
