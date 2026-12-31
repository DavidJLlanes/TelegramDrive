import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeHarness } from './helpers/harness.js';
import * as server from '../server/features/folder-groups/styles.js';
import { ALIGNS, LINES, TITLES, splitFolders } from '../public/js/features/folder-groups/styles.js';

let h; let ids;
const list = async (path = '/') => (await h.call('GET', `/api/list?path=${encodeURIComponent(path)}`)).json;
const post = (url, body) => h.call('POST', `/api/folder-groups${url}`, body);

before(async () => {
  h = await makeHarness(); await h.login();
  for (const name of ['House', 'Jazz', 'Techno', 'Trance']) await h.call('POST', '/api/folders', { parent: '/', name });
  await h.call('POST', '/api/folders', { parent: '/Jazz', name: 'Bebop' });
  ids = Object.fromEntries((await list()).folders.map((f) => [f.name, f.id]));
});
after(() => h.close());

test('el catálogo de estilos es el mismo en el cliente y en el servidor', () => {
  for (const [client, name] of [[LINES, 'LINES'], [TITLES, 'TITLES'], [ALIGNS, 'ALIGNS']]) assert.deepEqual(client.map(([v]) => v), [...server[name]]);
});

test('crear, editar, ordenar y quitar; las carpetas nunca se borran', async () => {
  const a = await post('', { path: '/', name: '  Electrónica  ', line: 'wave', title: 'pill', align: 'center', color: 285, folders: [ids.Techno, ids.House, 'noexiste'] });
  assert.equal(a.res.status, 201);
  const b = await post('', { path: '/', name: '', line: 'dots' });
  let { groups } = await list();
  assert.deepEqual(groups.map((g) => [g.id, g.name, g.line, g.title, g.align, g.color]), [[a.json.id, 'Electrónica', 'wave', 'pill', 'center', 285], [b.json.id, '', 'dots', 'plain', 'left', -1]]);
  assert.deepEqual(new Set(groups[0].folders), new Set([ids.Techno, ids.House]));

  assert.equal((await post(`/${b.json.id}/move`, { dir: -1 })).json.moved, true);
  assert.equal((await post(`/${b.json.id}/move`, { dir: -1 })).json.moved, false, 'ya es el primero');
  assert.deepEqual((await list()).groups.map((g) => g.id), [b.json.id, a.json.id]);

  await h.call('PATCH', `/api/folder-groups/${a.json.id}`, { name: 'Clubs', folders: [ids.Techno, ids.Trance] });
  ({ groups } = await list());
  assert.equal(groups[1].name, 'Clubs'); assert.equal(groups[1].line, 'wave', 'lo que no se envía no cambia');
  assert.deepEqual(new Set(groups[1].folders), new Set([ids.Techno, ids.Trance]));

  await h.call('DELETE', `/api/folder-groups/${a.json.id}`);
  const after_ = await list();
  assert.equal(after_.groups.length, 1); assert.equal(after_.folders.length, 4);
  await h.call('DELETE', `/api/folder-groups/${b.json.id}`);
});

test('una carpeta está en un solo grupo y lo conserva al renombrarla, al ir a la papelera y tras sincronizar', async () => {
  const a = (await post('', { path: '/', name: 'A', folders: [ids.House] })).json.id;
  const b = (await post('', { path: '/', name: 'B' })).json.id;
  const of = async (id) => (await list()).groups.find((g) => g.id === id).folders;
  await post('/assign', { path: '/', folders: [ids.House], group: b });
  assert.deepEqual([await of(a), await of(b)], [[], [ids.House]]);
  await h.call('PATCH', '/api/folders', { path: '/House', name: 'Deep House' });
  assert.deepEqual(await of(b), [ids.House]);
  await h.call('DELETE', `/api/folders?path=${encodeURIComponent('/Deep House')}`);
  assert.deepEqual(await of(b), []);
  await h.call('PATCH', `/api/folder-groups/${b}`, { folders: [ids.Trance] }); // editar mientras está en la papelera no la saca del grupo
  await h.call('POST', '/api/trash/restore', { folders: [ids.House] });
  assert.deepEqual(new Set(await of(b)), new Set([ids.House, ids.Trance]));
  await h.catalog.startSync({ full: true });
  assert.equal((await of(b)).length, 2);
  await post('/assign', { path: '/', folders: [ids.House, ids.Trance], group: null });
  assert.deepEqual(await of(b), []);
});

test('valores no válidos, separador invisible y grupos de otra carpeta se rechazan', async () => {
  for (const bad of [{ line: 'x' }, { title: 'x' }, { align: 'x' }, { color: 9999 }, { name: 'n'.repeat(61) }, { name: '', line: 'none' }, { name: 'x', folders: 'no' }]) {
    assert.equal((await post('', { path: '/', ...bad })).res.status, 400, JSON.stringify(bad));
  }
  assert.equal((await post('', { path: '/NoExiste', name: 'x' })).res.status, 404);
  const jazz = (await post('', { path: '/Jazz', name: 'Dentro' })).json.id;
  assert.equal((await post('/assign', { path: '/', folders: [ids.Techno], group: jazz })).res.status, 400);
  assert.equal((await h.call('PATCH', '/api/folder-groups/99999', { name: 'x' })).res.status, 404);
  assert.equal((await list('/Jazz')).groups.length, 1);
});

test('reparto en pantalla: sin grupo arriba y el orden de llegada se respeta', () => {
  const folders = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  const { loose, groups } = splitFolders(folders, [{ id: 1, folders: ['d', 'b'] }, { id: 2, folders: [] }]);
  assert.deepEqual(loose.map((f) => f.id), ['a', 'c']);
  assert.deepEqual(groups.map((g) => g.folders.map((f) => f.id)), [['b', 'd'], []]);
  assert.equal(splitFolders(folders, undefined).loose.length, 4);
});
