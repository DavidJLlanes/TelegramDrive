// Última lista vista de cada carpeta: al volver (o al abrir la app) se pinta al momento y se actualiza en silencio.
// Se guarda en localStorage (unas pocas carpetas recientes) y se borra al cerrar sesión.
const KEY = 'tgd.lists';
const MAX_PATHS = 12;
const MAX_FILES = 120; // lo que cabe en la primera pantalla de sobra; el resto llega con la respuesta real

let memo = null;
const load = () => {
  if (memo) return memo;
  try { memo = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { memo = {}; }
  if (!memo || typeof memo !== 'object' || Array.isArray(memo)) memo = {};
  return memo;
};
const id = (path, sort) => `${sort}|${path}`;

/** { folders, files, total } guardado para esa carpeta y orden, o null. */
export function cachedList(path, sort) {
  const hit = load()[id(path, sort)];
  return hit && Array.isArray(hit.folders) && Array.isArray(hit.files) ? hit : null;
}

/** Guarda la respuesta; devuelve true si cambió respecto a lo guardado. */
export function storeList(path, sort, data) {
  const all = load();
  const key = id(path, sort);
  const entry = { folders: data.folders, groups: data.groups ?? [], files: data.files.slice(0, MAX_FILES), total: data.total, at: Date.now() };
  const before = all[key];
  const changed = !before || JSON.stringify([before.folders, before.groups ?? [], before.files, before.total]) !== JSON.stringify([entry.folders, entry.groups, entry.files, entry.total]);
  all[key] = entry;
  const keys = Object.keys(all).sort((a, b) => all[b].at - all[a].at);
  keys.slice(MAX_PATHS).forEach((k) => delete all[k]);
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* lleno o modo privado: solo en memoria */ }
  return changed;
}

export function clearListCache() {
  memo = {};
  try { localStorage.removeItem(KEY); } catch { /* modo privado */ }
}
