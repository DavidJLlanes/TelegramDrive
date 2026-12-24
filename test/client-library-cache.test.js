import { test } from 'node:test';
import assert from 'node:assert/strict';

const saved = new Map();
globalThis.localStorage = { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v), removeItem: (k) => saved.delete(k) };
const { cachedView, storeView, clearLibraryCache } = await import('../public/js/core/library-cache.js');

test('la biblioteca recuerda cada pestaña, avisa solo si algo cambió y se borra al cerrar sesión', () => {
  assert.equal(cachedView('albums'), null);
  assert.equal(storeView('albums', undefined, undefined, { items: [{ album: 'Marea' }] }), true);
  assert.equal(storeView('albums', undefined, undefined, { items: [{ album: 'Marea' }] }), false);
  assert.equal(cachedView('albums').items[0].album, 'Marea');
  storeView('album', 'Los Faroles', 'Marea', { tracks: [{ id: 1 }] });
  assert.equal(cachedView('album', 'Los Faroles', 'Otro'), null);
  assert.deepEqual([...saved.keys()], ['tgd.lib.albums']); // los detalles, solo en memoria
  clearLibraryCache();
  assert.equal(cachedView('albums'), null);
  assert.equal(saved.size, 0);
});
