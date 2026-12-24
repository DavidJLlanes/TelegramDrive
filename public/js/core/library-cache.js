// Lo último que se vio en cada pestaña de Música: al entrar se pinta al momento y se actualiza por detrás.
// Las pestañas principales se guardan también en el dispositivo; los detalles (un álbum, un artista) solo en memoria. Se borra al cerrar sesión.
const KEY = 'tgd.lib.';
const SAVED = ['albums', 'artists', 'genres', 'playlists'];
const MAX_CHARS = 900_000;
const MAX_DETAILS = 60;

const memo = new Map(); // clave → { json, data }
const keyOf = (view, a, b) => JSON.stringify([view, a ?? null, b ?? null]);
const isSaved = (view, a) => a === undefined && SAVED.includes(view);

/** Datos guardados de esa vista, o null. */
export function cachedView(view, a, b) {
  if (view === 'offline') return null; // ya está en el dispositivo
  const key = keyOf(view, a, b);
  if (!memo.has(key) && isSaved(view, a)) {
    try {
      const json = localStorage.getItem(KEY + view);
      const data = json ? JSON.parse(json) : null;
      if (Array.isArray(data?.items)) memo.set(key, { json, data });
    } catch { /* modo privado o dato roto: se pide a la red */ }
  }
  return memo.get(key)?.data ?? null;
}

/** Guarda la respuesta; devuelve true si cambió respecto a lo guardado. */
export function storeView(view, a, b, data) {
  if (view === 'offline') return true;
  const key = keyOf(view, a, b);
  const json = JSON.stringify(data);
  const changed = memo.get(key)?.json !== json;
  if (!changed) return false;
  memo.delete(key); memo.set(key, { json, data });
  if (memo.size > MAX_DETAILS) memo.delete(memo.keys().next().value);
  if (isSaved(view, a)) {
    try { if (json.length < MAX_CHARS) localStorage.setItem(KEY + view, json); else localStorage.removeItem(KEY + view); } catch { /* lleno: solo en memoria */ }
  }
  return true;
}

export function clearLibraryCache() {
  memo.clear();
  try { SAVED.forEach((v) => localStorage.removeItem(KEY + v)); } catch { /* modo privado */ }
}
