// Controlador de datos: sincroniza la API con el estado de la aplicación.
import { api } from './api.js';
import { appState } from './store.js';
import { toastError } from '../ui/toast.js';
import { loadLibrary } from './library.js';
import { loadTrash } from './trash.js';
import { loadPage } from './page.js';
import { viewHash, SEARCH_VIEW } from './views.js';
import { cachedList, storeList } from './list-cache.js';
import { retryDelay } from './retry-delay.js';

let token = 0;
/** Invalida las cargas en curso (la última navegación gana, sea carpeta o biblioteca). */
export const nextToken = () => { token += 1; return token; };
export const isCurrent = (t) => t === token;

const PAGE = 300;

let retryTimer; let tries = 0; let lost = false; // lost: lo que se ve no está confirmado por el servidor

/** Reintenta la carpeta que no se pudo cargar (al pasar un rato, al volver la conexión o al volver a la app). */
export function retryPath() {
  clearTimeout(retryTimer);
  const { section, results, path } = appState.get();
  if (lost && section === 'files' && results === null) loadPath(path, { again: true });
}

export async function loadPath(path = appState.get().path, { again = false } = {}) {
  const mine = nextToken();
  clearTimeout(retryTimer);
  if (!again) tries = 0;
  lost = false;
  const { sort } = appState.get();
  const cached = cachedList(path, sort); // lo último visto se pinta ya, sin esqueleto ni parpadeo
  appState.set({ section: 'files', selected: [], selectMode: false, path, loadingMore: false, query: '', results: null, found: null,
    failed: null, ...(cached ? { folders: cached.folders, groups: cached.groups ?? [], files: cached.files, total: cached.total, loading: false } : { loading: true }) });
  try {
    const data = await api.list(path, { sort, limit: PAGE });
    if (mine !== token) return;
    tries = 0;
    const changed = storeList(data.path, sort, data);
    // Igual que lo ya pintado: no se toca nada (ni se rehacen las tarjetas)
    if (cached && !changed && data.path === path && data.files.length <= cached.files.length) {
      api.folders().then(({ folders }) => appState.set({ folderPaths: folders })).catch(() => {});
      return;
    }
    appState.set({ path: data.path, folders: data.folders, groups: data.groups ?? [], files: data.files, total: data.total, loading: false });
    api.folders().then(({ folders }) => appState.set({ folderPaths: folders })).catch(() => {});
  } catch (err) {
    if (mine !== token) return;
    const wait = retryDelay(err, tries);
    if (wait !== null) { // corte de red o servidor reiniciándose: se conserva lo último visto y se reintenta solo
      lost = true;
      if (!tries && cached) toastError(new Error('No se pudo actualizar la carpeta. Se reintenta solo.'));
      tries += 1;
      retryTimer = setTimeout(retryPath, wait);
      if (cached) return;
    }
    appState.set({ loading: false, folders: [], groups: [], files: [], total: 0, failed: err.status ? err.message : 'No hay conexión con el servidor.' });
  }
}

/** Siguiente página de la carpeta actual (scroll infinito). */
export async function loadMore() {
  const s = appState.get();
  if (s.loading || s.loadingMore || s.results !== null || s.files.length >= s.total) return;
  const mine = token;
  appState.set({ loadingMore: true });
  try {
    const data = await api.list(s.path, { sort: s.sort, offset: s.files.length, limit: PAGE });
    if (mine !== token) return;
    appState.set({ files: [...appState.get().files, ...data.files], total: data.total, loadingMore: false });
  } catch (err) {
    appState.set({ loadingMore: false });
    toastError(err);
  }
}


export function reload() {
  const { section, lib, results, query } = appState.get();
  if (results !== null && query.trim().length > 1) return runSearch(query.trim()); // con resultados en pantalla se repite la búsqueda
  if (section === 'trash') return loadTrash();
  if (section === 'page') return loadPage(appState.get().page.id, appState.get().page.parts);
  return section === 'library' ? loadLibrary(lib) : loadPath();
}

let searchTimer;
export function search(query) {
  clearTimeout(searchTimer);
  const q = query.trim();
  appState.set({ query });
  const { section, page } = appState.get();
  if (section === 'library') return; // la biblioteca filtra su propia lista por etiquetas (ui/library-filter.js)
  // En la pantalla de búsqueda el texto va en la dirección: al volver atrás desde un resultado, la búsqueda sigue ahí
  if (section === 'page' && page.id === SEARCH_VIEW) history.replaceState(history.state, '', viewHash(SEARCH_VIEW, ...(q ? [q] : [])));
  if (q.length < 2) { appState.set({ results: null, found: null, selected: [], selectMode: false }); return; }
  searchTimer = setTimeout(() => runSearch(q), 250);
}

/** Cambia en qué se busca y repite la búsqueda que haya escrita. */
export function setSearchScope(searchIn) {
  appState.set({ searchIn, selected: [], selectMode: false });
  const q = appState.get().query.trim();
  if (q.length > 1) { clearTimeout(searchTimer); runSearch(q); }
}

async function runSearch(q) {
  const { searchIn } = appState.get();
  try {
    const { files, folders, albums, artists } = await api.search(q, searchIn);
    if (appState.get().query.trim() === q && appState.get().searchIn === searchIn) appState.set({ results: files, found: { folders, albums, artists } });
  } catch (err) { toastError(err); }
}

export async function refreshStats() {
  try { appState.set({ stats: await api.stats() }); } catch { /* opcional */ }
}

let watching = false;
/** Mientras Telegram se está indexando, consulta el progreso y recarga la lista al terminar. */
export async function watchSync() {
  if (watching) return;
  watching = true;
  let was = false;
  try {
    for (;;) {
      const stats = await api.stats();
      appState.set({ stats });
      const running = Boolean(stats.sync?.running || stats.tagging?.running || stats.retag?.running);
      if (was && !running) await reload();
      was = running;
      if (!running) break;
      await new Promise((r) => setTimeout(r, 1500));
    }
  } catch { /* se reintentará en la siguiente acción */ } finally { watching = false; }
}

/** Archivos de la vista actual (resultados de búsqueda o carpeta), ordenados como se muestran. */
export function visibleFiles() {
  const { results, files } = appState.get();
  return results ?? files;
}
