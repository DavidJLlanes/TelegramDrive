import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeHarness } from './helpers/harness.js';

let h; let call; const ids = {};
const list = async (p) => (await call('GET', `/api/list?path=${encodeURIComponent(p)}`)).json;
const isFolder = (m) => m.message.includes('"t":"folder"');
before(async () => {
  h = await makeHarness(); call = h.call; await h.login();
  for (const [parent, name] of [['/', 'Música'], ['/Música', 'Techno'], ['/Música/Techno', 'CD1'], ['/', 'Suelta']]) await call('POST', '/api/folders', { parent, name });
  ids.cd = h.catalog.tree.resolve('/Música/Techno/CD1'); ids.suelta = h.catalog.tree.resolve('/Suelta');
  ids.song = h.tg.addFile({ folder: ids.cd, name: 'a.mp3' }).id;
  h.tg.addFile({ folder: ids.suelta, name: 'b.mp3' });
  await call('POST', '/api/refresh'); await h.waitSync();
});
after(() => h.close());

test('el índice pierde las carpetas: al arrancar se relee el historial (sin buscador) y vuelven solas', async () => {
  h.tg.iterTagged = async function* () { /* el buscador de Telegram no devuelve nada */ };
  h.db.stmt("DELETE FROM folders WHERE name IN ('Música', 'Suelta')").run();
  h.catalog.tree.reload();
  assert.deepEqual((await list('/')).folders, []); // lo que veía el usuario
  await h.catalog.startSync();
  assert.deepEqual((await list('/')).folders.map((f) => f.name), ['Música', 'Suelta']);
  assert.equal((await list('/Música/Techno/CD1')).files.length, 1);
});

test('si tampoco están en Telegram, se reconstruyen: ruta real por las miniaturas; el resto, aparte', async () => {
  const dir = path.join(h.dataDir, 'thumbs', 'Música', 'Techno', 'CD1');
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, `${ids.song}.webp`), 'x');
  [...h.tg.messages.values()].filter(isFolder).forEach((m) => h.tg.messages.delete(m.id));
  h.db.stmt('DELETE FROM folders').run(); h.catalog.tree.reload();
  await call('POST', '/api/refresh'); await h.waitSync();
  assert.deepEqual((await list('/')).folders.map((f) => f.name), ['Carpetas recuperadas', 'Música']);
  assert.equal((await list('/Música/Techno/CD1')).files.length, 1);
  assert.equal(h.catalog.tree.resolve('/Música/Techno/CD1'), ids.cd);
  assert.equal((await list('/Carpetas recuperadas/Carpeta sin nombre')).files.length, 1);
  await call('POST', '/api/refresh'); await h.waitSync(); // otra sincronización no las borra ni las duplica
  assert.equal((await list('/')).folders.length, 2);
});

test('una carpeta reconstruida se publica en Telegram al renombrarla y se puede borrar', async () => {
  assert.equal((await call('PATCH', '/api/folders', { path: '/Carpetas recuperadas/Carpeta sin nombre', name: 'Suelta' })).res.status, 200);
  assert.ok(h.catalog.tree.get(ids.suelta).msgId > 0);
  assert.ok([...h.tg.messages.values()].some((m) => isFolder(m) && m.message.includes(ids.suelta)));
});

test('subcarpeta conocida con la madre perdida: la madre recupera su nombre', async () => {
  h.db.stmt("DELETE FROM folders WHERE name = 'Techno'").run(); h.catalog.tree.reload();
  await h.catalog.startSync();
  assert.equal((await list('/Música/Techno/CD1')).files.length, 1);
});
