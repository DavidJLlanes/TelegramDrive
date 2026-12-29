// Controlador de la biblioteca de música (artistas, álbumes, géneros) basada en las etiquetas.
import { api } from './api.js';
import { appState } from './store.js';
import { nextToken, isCurrent } from './drive.js';
import { offlineTracks } from './offline.js';
import { cachedView, storeView } from './library-cache.js';
import { onAppStart } from './hooks.js';

async function fetchView({ view, a, b }) {
  switch (view) {
    case 'artists': return { items: (await api.artists()).artists };
    case 'genres': return { items: (await api.genres()).genres };
    case 'artist': return { items: (await api.albums({ artist: a })).albums };
    case 'genre': return { items: (await api.albums({ genre: a })).albums };
    case 'playlists': return { items: (await api.playlists()).playlists };
    case 'playlist': { const p = await api.playlist(a); return { tracks: p.files, name: p.name }; }
    case 'offline': return { tracks: offlineTracks() };
    case 'album': return { tracks: (await api.tracks({ artist: a, album: b })).files };
    default: return { items: (await api.albums()).albums };
  }
}

export async function loadLibrary(route) {
  const mine = nextToken();
  const { view = 'albums', a, b } = route;
  const cached = cachedView(view, a, b); // lo último visto se pinta ya y se actualiza en silencio
  appState.set({ section: 'library', selected: [], selectMode: false, query: '', results: null, found: null, lib: { view, a, b, loading: !cached, items: [], tracks: [], ...cached } });
  try {
    const data = await fetchView({ view, a, b });
    const changed = storeView(view, a, b, data);
    if (!isCurrent(mine) || (cached && !changed)) return;
    appState.set({ lib: { view, a, b, loading: false, items: [], tracks: [], ...data } });
    if (!appState.get().folderPaths.length) api.folders().then(({ folders }) => appState.set({ folderPaths: folders })).catch(() => {});
  } catch (err) {
    if (!isCurrent(mine) || cached) return; // sin red se sigue viendo lo guardado
    // No se da por vacía una biblioteca que no se pudo leer
    appState.set({ lib: { view, a, b, loading: false, items: [], tracks: [], failed: err.status ? err.message : 'No hay conexión con el servidor.' } });
  }
}

/** Con la app ya abierta y en reposo se dejan preparadas las pestañas de Música, para que la primera visita también sea inmediata. */
onAppStart(async () => {
  await new Promise((r) => setTimeout(r, 1200));
  if (navigator.connection?.saveData || !navigator.onLine) return;
  for (const view of ['albums', 'artists', 'genres', 'playlists']) {
    try { storeView(view, undefined, undefined, await fetchView({ view })); } catch { return; } // sin red o sin sesión: ya se pedirá al entrar
  }
});
