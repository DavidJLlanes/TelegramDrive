// Las cuatro secciones de la barra inferior del móvil y a cuál pertenece cada pantalla.
import { appState } from './store.js';
import { navigate, navigateLib } from './router.js';
import { getView, navigateView, SEARCH_VIEW } from './views.js';

const MUSIC_PAGES = new Set(['revision']);
const PHOTO_PAGES = new Set(['fotos', 'albumes-fotos']);

/** 'files' | 'music' | 'photos' | 'search' | null (ajustes, papelera…). */
export function sectionOf(s) {
  if (s.section === 'files') return 'files';
  if (s.section === 'library') return 'music';
  if (s.section !== 'page') return null;
  if (s.page.id === SEARCH_VIEW) return 'search';
  if (MUSIC_PAGES.has(s.page.id)) return 'music';
  return PHOTO_PAGES.has(s.page.id) ? 'photos' : null;
}

const VIEW_NAMES = { albums: 'Álbumes', artists: 'Artistas', genres: 'Géneros', playlists: 'Listas' };
const PARENT_VIEW = { album: 'albums', artist: 'artists', genre: 'genres', playlist: 'playlists' };
let albumFrom = null; // artista o género desde el que se abrió el álbum
appState.subscribe((s) => {
  if (s.section !== 'library') return;
  if (s.lib.view === 'artist' || s.lib.view === 'genre') albumFrom = { view: s.lib.view, a: s.lib.a };
  else if (s.lib.view !== 'album') albumFrom = null;
});

/** Nivel superior de la pantalla actual: { label, run }, o null si ya es la raíz de su sección. */
export function parentScreen(s) {
  if (s.section === 'files') {
    if (s.path === '/') return null;
    const up = s.path.slice(0, s.path.lastIndexOf('/')) || '/';
    return { label: up === '/' ? 'Inicio' : up.split('/').pop(), run: () => navigate(up) };
  }
  if (s.section === 'library') {
    const parent = PARENT_VIEW[s.lib.view];
    if (!parent) return null;
    if (s.lib.view === 'album' && albumFrom) { const from = albumFrom; return { label: from.a, run: () => navigateLib(from.view, from.a) }; }
    return { label: VIEW_NAMES[parent], run: () => navigateLib(parent) };
  }
  if (s.section === 'page') {
    if (s.page.parts?.length && s.page.id !== SEARCH_VIEW) return { label: getView(s.page.id)?.label ?? 'Atrás', run: () => navigateView(s.page.id) };
    if (sectionOf(s)) return null;
  }
  return { label: 'Inicio', run: () => navigate('/') };
}
