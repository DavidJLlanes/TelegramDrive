// Filtro de la biblioteca: solo etiquetas ID3, sin distinguir mayúsculas ni tildes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { libraryQuery, filterItems, filterTracks, searchPlaceholder } from '../public/js/ui/library-filter.js';

test('artistas, géneros y álbumes se filtran por su etiqueta', () => {
  const q = libraryQuery('  RICHIE  ');
  assert.deepEqual(filterItems('artists', [{ name: 'Richie Hawtin' }, { name: 'Plastikman' }], q).map((a) => a.name), ['Richie Hawtin']);
  assert.equal(filterItems('genres', [{ name: 'Techno' }, { name: 'Electrónica' }], libraryQuery('electronica')).length, 1);
  const albums = [{ album: 'DE9', band: 'Richie Hawtin' }, { album: 'Consumed', band: 'Plastikman' }];
  assert.deepEqual(filterItems('albums', albums, q).map((a) => a.album), ['DE9']);         // por artista del álbum
  assert.deepEqual(filterItems('artist', albums, libraryQuery('consu')).map((a) => a.album), ['Consumed']);
  assert.equal(filterItems('artists', albums, ''), albums);                                // sin texto, la lista entera
});

test('las canciones se filtran por etiquetas, nunca por el nombre del archivo', () => {
  const tracks = [
    { name: 'richie.mp3', tags: { title: 'Track 1', artist: 'Otro' } },
    { name: 'x.mp3', tags: { title: 'Minus', artist: 'Richie Hawtin' } },
  ];
  assert.deepEqual(filterTracks(tracks, libraryQuery('richie')).map((t) => t.name), ['x.mp3']);
});

test('el buscador dice qué busca en cada sitio', () => {
  assert.equal(searchPlaceholder({ section: 'files' }), 'Buscar por nombre de archivo…');
  assert.equal(searchPlaceholder({ section: 'library', lib: { view: 'artists' } }), 'Buscar artista…');
  assert.equal(searchPlaceholder({ section: 'library', lib: { view: 'genres' } }), 'Buscar género…');
  assert.equal(searchPlaceholder({ section: 'library', lib: { view: 'albums' } }), 'Buscar álbum o artista…');
});
