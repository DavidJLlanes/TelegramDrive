import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeHarness } from './helpers/harness.js';
import { mp3WithTags } from './helpers/id3.js';
import { SCOPES } from '../server/services/search.js';
import { SEARCH_SCOPES } from '../public/js/core/search-scopes.js';

let h;
const find = async (q, scope) => (await h.call('GET', `/api/search?${new URLSearchParams({ q, ...(scope ? { in: scope } : {}) })}`)).json;
const names = (list) => list.map((f) => f.name).sort();

before(async () => {
  h = await makeHarness(); await h.login();
  await h.call('POST', '/api/folders', { parent: '/', name: 'Marea' });
  const folder = h.catalog.tree.resolve('/Marea');
  const song = (name, tags) => h.tg.addFile({ folder, name, bytes: mp3WithTags(tags) });
  song('uno.mp3', { title: 'Intro', artist: 'Neón', album: 'Marea Álta' });
  song('dos.mp3', { title: 'Marea', artist: 'Otro', album: 'Recopilatorio' });
  song('tres.mp3', { title: 'Luz', artist: 'Otro feat. Neón', album: 'Recopilatorio' });
  h.tg.addFile({ folder, name: 'marea-neon.pdf', size: 10 });
  await h.catalog.startSync(); await h.catalog.tagger.kick(); 
  for (let i = 0; i < 100 && h.catalog.tagger.state().running; i += 1) await new Promise((r) => setTimeout(r, 20));
});
after(() => h.close());

test('los filtros son los mismos en el cliente y en el servidor', () => assert.deepEqual(SEARCH_SCOPES.map(([id]) => id), [...SCOPES]));

test('archivo y carpeta: solo por su nombre', async () => {
  const file = await find('marea', 'file');
  assert.deepEqual([names(file.files), file.folders, file.albums, file.artists], [['marea-neon.pdf'], [], [], []]);
  const folder = await find('MAREA', 'folder');
  assert.deepEqual([names(folder.folders), folder.files, folder.albums], [['Marea'], [], []]);
});

test('álbum: por la etiqueta, sin distinguir acentos; no cuenta el título ni el nombre de la carpeta', async () => {
  const r = await find('marea alta', 'album');
  assert.deepEqual([names(r.files), r.albums.map((a) => a.album), r.folders], [['uno.mp3'], ['Marea Álta'], []]);
  assert.deepEqual(names((await find('marea', 'album')).files), ['uno.mp3']);
});

test('artista: sus álbumes y también las canciones en las que colabora', async () => {
  const r = await find('neon', 'artist');
  assert.deepEqual(names(r.files), ['tres.mp3', 'uno.mp3']);
  assert.ok(r.artists.some((a) => a.name === 'Neón') && r.albums.some((a) => a.album === 'Marea Álta'));
  assert.equal(r.folders.length, 0);
});

test('sin filtro busca en todo; uno inventado se rechaza y los comodines no cuentan', async () => {
  const all = await find('marea');
  assert.equal(all.files.length, 3); assert.equal(all.folders.length, 1); assert.deepEqual(all.albums.map((a) => a.album), ['Marea', 'Marea Álta'], 'al buscar en todo cuenta también la carpeta que hace de álbum de lo que no tiene etiquetas');
  assert.equal((await h.call('GET', '/api/search?q=marea&in=x')).res.status, 400);
  for (const s of SCOPES) assert.equal((await find('%%', s)).files.length, 0, s);
  assert.deepEqual(await find('m', 'artist'), { files: [], folders: [], albums: [], artists: [] });
});
