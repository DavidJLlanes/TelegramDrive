// Filtro de la biblioteca con la barra de búsqueda: solo mira las etiquetas ID3 (nunca el nombre del archivo).
import { scopePlaceholder } from '../core/search-scopes.js';

const fold = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Qué etiquetas cuentan en cada vista
const ITEM_FIELDS = {
  artists: (a) => [a.name],
  genres: (g) => [g.name],
  playlists: (p) => [p.name],
  artist: (a) => [a.album],
  genre: (a) => [a.album, a.band],
};
const albumFields = (a) => [a.album, a.band];
const trackFields = (t) => [t.tags?.title, t.tags?.artist, t.tags?.band, t.tags?.album, t.tags?.genre];

const matches = (values, q) => values.some((v) => fold(v).includes(q));

/** Texto de búsqueda normalizado ('' si no hay filtro). */
export const libraryQuery = (query) => fold(query).trim();

export const filterItems = (view, items, q) => (q ? items.filter((it) => matches((ITEM_FIELDS[view] ?? albumFields)(it), q)) : items);
export const filterTracks = (tracks, q) => (q ? tracks.filter((t) => matches(trackFields(t), q)) : tracks);

/** Texto del buscador según la vista. */
export function searchPlaceholder(s) {
  if (s.section !== 'library') return scopePlaceholder(s.searchIn);
  return {
    artists: 'Buscar artista…', genres: 'Buscar género…', playlists: 'Buscar lista…',
    artist: 'Buscar álbum…', genre: 'Buscar álbum o artista…',
    album: 'Buscar canción…', playlist: 'Buscar canción…', offline: 'Buscar canción…',
  }[s.lib?.view] ?? 'Buscar álbum o artista…';
}
