// Auditoría de diciembre de 2026: nada se pierde, se recorta en silencio ni tira el servicio.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeHarness } from './helpers/harness.js';
import { encodeFolder } from '../server/telegram/codec.js';
import { createZipTickets } from '../server/services/zip-tickets.js';

let h; let call; let folder;
const DAY = 86_400_000;
const sync = async (body) => { await call('POST', '/api/refresh', body); await h.waitSync(); };
const add = (name, bytes = Buffer.alloc(300, 1)) => h.tg.addFile({ folder, name, bytes }).id;
before(async () => {
  h = await makeHarness(); call = h.call; await h.login();
  await call('POST', '/api/folders', { parent: '/', name: 'Música' });
  folder = h.catalog.tree.resolve('/Música');
});
after(() => h.close());

test('restaurar un archivo que Telegram ya no deja editar: se reenvía y conserva letra, álbumes, listas y enlaces', async () => {
  const id = add('vieja.mp3'); await sync(); await h.catalog.tagger.promise;
  assert.equal((await call('DELETE', `/api/files/${id}`)).res.status, 204);
  h.db.stmt("INSERT INTO lyrics (msg_id, text, source, updated_at) VALUES (?, 'la la', 'user', 1)").run(id);
  h.catalog.playlistsRepo.upsert({ id: 'lista1', msgId: (await h.tg.sendText('x')).id, name: 'Lista', ids: [id] });
  h.tg.expired.add(id);
  assert.equal((await call('POST', '/api/trash/restore', { files: [id] })).res.status, 200);
  const file = (await call('GET', '/api/list?path=/M%C3%BAsica')).json.files.find((f) => f.name === 'vieja.mp3');
  assert.ok(file && file.id !== id);
  assert.equal(h.tg.messages.has(id), false);
  assert.equal(h.db.stmt('SELECT text FROM lyrics WHERE msg_id = ?').get(file.id).text, 'la la');
  assert.deepEqual(h.catalog.playlistsRepo.get('lista1').ids, [file.id]);
  await sync();
  assert.equal((await call('GET', '/api/list?path=/M%C3%BAsica')).json.files.length, 1);
});

test('la purga automática solo borra lo que Telegram confirma que sigue en la papelera', async () => {
  const kept = add('restaurada-en-otro-sitio.mp3'); const gone = add('si-eliminada.mp3'); await sync();
  await call('DELETE', `/api/files/${kept}`); await call('DELETE', `/api/files/${gone}`);
  const old = Date.now() - 40 * DAY;
  h.db.stmt('UPDATE files SET trashed = ? WHERE msg_id IN (?, ?)').run(old, kept, gone);
  const caption = (id, x) => { const m = h.tg.messages.get(id); m.message = m.message.replace(/,"x":\d+/, x ? `,"x":${x}` : ''); };
  caption(kept, 0); caption(gone, old);
  assert.equal((await h.catalog.trash.purge()).deleted, 1);
  assert.equal(h.tg.messages.has(kept), true);
  assert.equal(h.tg.messages.has(gone), false);
  await sync();
});

test('dos mensajes de la misma carpeta: manda el más nuevo, no revive el antiguo', async () => {
  h.tg.messages.set(900, { id: 900, date: 1, message: encodeFolder({ id: 'aaaaaaaaaa', parent: 'root', name: 'Antigua', trashed: 5 }) });
  h.tg.messages.set(901, { id: 901, date: 1, message: encodeFolder({ id: 'aaaaaaaaaa', parent: 'root', name: 'Actual' }) });
  await sync();
  assert.deepEqual([h.catalog.tree.get('aaaaaaaaaa').name, h.catalog.tree.get('aaaaaaaaaa').trashed], ['Actual', 0]);
});

test('lo que se cambia mientras se lee el chat no se pisa con lo leído antes', async () => {
  const id = add('original.mp3'); const other = add('borrar.mp3'); await sync();
  const real = h.tg.iterAll;
  h.tg.iterAll = async function* (o) {
    const read = []; for await (const m of real.call(h.tg, o)) read.push({ ...m });
    yield* read.slice(0, 1);
    await call('PATCH', `/api/files/${id}`, { name: 'renombrada.mp3' });
    await call('DELETE', `/api/files/${other}?permanent=1`);
    yield* read.slice(1);
  };
  await sync(); h.tg.iterAll = real;
  const names = (await call('GET', '/api/list?path=/M%C3%BAsica')).json.files.map((f) => f.name);
  assert.ok(names.includes('renombrada.mp3')); assert.ok(!names.includes('original.mp3') && !names.includes('borrar.mp3'));
});

test('un fallo de Telegram a mitad de un ZIP corta esa descarga, no el servicio', async () => {
  const id = add('zip.mp3'); await sync();
  const real = h.tg.readRange;
  h.tg.readRange = async function* () { yield Buffer.alloc(10); throw new Error('conexión cortada'); };
  await assert.rejects(async () => { const r = await h.raw(`/api/zip?ids=${id}`); await r.arrayBuffer(); });
  h.tg.readRange = real;
  assert.equal((await fetch(`${h.base}/healthz`)).status, 200);
});

test('selección grande en ZIP: por clave, con caducidad', async () => {
  const ids = (await call('GET', '/api/list?path=/M%C3%BAsica')).json.files.map((f) => f.id);
  const { ticket } = (await call('POST', '/api/zip', { ids })).json;
  assert.equal(Buffer.from(await (await h.raw(`/api/zip?ticket=${ticket}`)).arrayBuffer()).subarray(0, 2).toString(), 'PK');
  assert.equal((await call('GET', '/api/zip?ticket=nada')).res.status, 400);
  let t = 0; const box = createZipTickets(() => t); const key = box.create([1]); t = 11 * 60_000;
  assert.equal(box.ids(key), null);
});

test('más de 10.000 canciones de un género: salen todas; y la cola guardada también', async () => {
  h.db.tx(() => { for (let i = 0; i < 12_000; i += 1) h.db.stmt("INSERT INTO files (msg_id, folder, name, key, size, mime, kind, date, tagged, title, artist, band, album, genre) VALUES (?, ?, ?, 'k', 1, 'audio/mpeg', 'audio', 1, 1, 't', 'a', 'a', 'b', 'Techno')").run(1_000_000 + i, folder, `m${i}.mp3`); });
  const files = (await call('GET', '/api/library/tracks?genre=Techno')).json.files;
  assert.equal(files.length, 12_000);
  assert.equal((await call('POST', '/api/files/lookup', { ids: files.map((f) => f.id) })).json.files.length, 12_000);
  h.db.stmt('DELETE FROM files WHERE msg_id >= 1000000').run();
});

test('cambiar etiquetas: si Telegram pide esperar, espera y no se salta canciones', async () => {
  const id = add('espera.mp3'); await sync(); await h.catalog.tagger.promise;
  const real = h.tg.editText; let fails = 1;
  h.tg.editText = async (...a) => { if (fails) { fails -= 1; throw Object.assign(new Error('FLOOD'), { errorMessage: 'FLOOD', seconds: 0.05 }); } return real.apply(h.tg, a); };
  h.catalog.retag.startRows([h.catalog.repo.get(id)], { genre: 'Trance' });
  while (h.catalog.retag.job.running) await new Promise((r) => setTimeout(r, 50));
  h.tg.editText = real;
  assert.deepEqual([h.catalog.retag.job.failed, h.catalog.repo.get(id).genre], [0, 'Trance']);
});

test('lista con mensaje caducado: se puede seguir editando', async () => {
  const id = add('para-lista.mp3'); await sync();
  const list = (await call('POST', '/api/playlists', { name: 'Editable', ids: [id] })).json;
  h.tg.expired.add(h.catalog.playlistsRepo.get(list.id).msgId);
  assert.equal((await call('PATCH', `/api/playlists/${list.id}`, { name: 'Editada' })).res.status, 200);
  assert.equal(h.catalog.playlistsRepo.get(list.id).name, 'Editada');
});

test('copias del índice: se guardan, se abren y no se acumulan', async () => {
  const { saveIndexCopy } = await import('../server/services/index-copy.js');
  let file; for (let i = 0; i < 5; i += 1) { file = saveIndexCopy(h.db, 'diaria'); await new Promise((r) => setTimeout(r, 5)); }
  const { DatabaseSync } = await import('node:sqlite');
  const copy = new DatabaseSync(file, { readOnly: true });
  assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM folders').get().n, h.db.stmt('SELECT COUNT(*) AS n FROM folders').get().n); copy.close();
  assert.equal(fs.readdirSync(path.join(h.dataDir, 'index-backups')).filter((f) => f.includes('diaria')).length, 3);
});

test('si el grupo se convierte en supergrupo, la app lo dice', async () => {
  h.tg.chatProblem = async () => 'El grupo donde se guardan tus archivos se ha convertido en supergrupo';
  h.catalog.health.checks = 0; await h.catalog.health.check();
  assert.match((await call('GET', '/api/stats')).json.health.reason, /supergrupo/);
  delete h.tg.chatProblem; h.catalog.health.checks = 0; await h.catalog.health.check();
  assert.equal((await call('GET', '/api/stats')).json.health.ok, true);
});
