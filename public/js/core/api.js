// Cliente HTTP. Todas las URLs son relativas al documento: la app funciona bajo cualquier prefijo (/telegram/).
export class ApiError extends Error {
  /** `retryAfter`: segundos que pide esperar Telegram (solo con código FLOOD_WAIT). */
  constructor(status, message, code, retryAfter) { super(message); this.status = status; this.code = code; this.retryAfter = retryAfter; }
}

const listeners = new Set();
export const onUnauthorized = (fn) => listeners.add(fn);

const url = (path, query) => {
  const u = new URL(`api/${path}`, document.baseURI);
  Object.entries(query ?? {}).forEach(([k, v]) => v != null && u.searchParams.set(k, v));
  return u;
};

async function request(path, { method = 'GET', body, query } = {}) {
  const res = await fetch(url(path, query), {
    method,
    credentials: 'same-origin',
    headers: body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : undefined,
    body: body instanceof FormData || !body ? body : JSON.stringify(body),
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== 'auth/login') listeners.forEach((fn) => fn());
    throw new ApiError(res.status, data.error || `Error ${res.status}`, data.code, data.retryAfter);
  }
  return data;
}

export const api = {
  status: () => request('auth/status'),
  login: (password, code) => request('auth/login', { method: 'POST', body: { password, code } }),
  logout: () => request('auth/logout', { method: 'POST' }),
  list: (path, opts = {}) => request('list', { query: { path, ...opts } }),
  search: (q, scope = 'all') => request('search', { query: { q, in: scope } }),
  folders: () => request('folders'),
  stats: () => request('stats'),
  queue: (path, recursive = true, opts = {}) => request('queue', { query: { path, recursive: recursive ? 1 : 0, ...opts } }),
  artists: () => request('library/artists'),
  genres: () => request('library/genres'),
  albums: (filter = {}) => request('library/albums', { query: filter }),
  tracks: (filter = {}) => request('library/tracks', { query: filter }),
  refresh: (confirmPrune = false) => request('refresh', { method: 'POST', body: { confirmPrune } }),
  createFolder: (parent, name) => request('folders', { method: 'POST', body: { parent, name } }),
  renameFolder: (path, name) => request('folders', { method: 'PATCH', body: { path, name } }),
  setFolderStyle: (path, style) => request('folders', { method: 'PATCH', body: { path, ...style } }),
  setFoldersStyle: (paths, style) => request('folders/style', { method: 'PATCH', body: { paths, ...style } }),
  removeCovers: (ids) => request('covers/remove', { method: 'POST', body: { ids } }),
  moveFolder: (path, parent) => request('folders', { method: 'PATCH', body: { path, parent } }),
  deleteFolder: (path) => request('folders', { method: 'DELETE', query: { path } }),
  renameFile: (id, name) => request(`files/${id}`, { method: 'PATCH', body: { name } }),
  moveFile: (id, parent) => request(`files/${id}`, { method: 'PATCH', body: { parent } }),
  deleteFile: (id) => request(`files/${id}`, { method: 'DELETE' }),
  lookup: (ids) => request('files/lookup', { method: 'POST', body: { ids } }),
  bulk: (body) => request('bulk', { method: 'POST', body }),
  trash: () => request('trash'),
  restore: (body) => request('trash/restore', { method: 'POST', body }),
  destroy: (body) => request('trash/delete', { method: 'POST', body }),
  emptyTrash: () => request('trash/empty', { method: 'POST' }),
  playlists: () => request('playlists'),
  playlist: (id) => request(`playlists/${id}`),
  createPlaylist: (name, ids = []) => request('playlists', { method: 'POST', body: { name, ids } }),
  updatePlaylist: (id, body) => request(`playlists/${id}`, { method: 'PATCH', body }),
  deletePlaylist: (id) => request(`playlists/${id}`, { method: 'DELETE' }),
  shares: () => request('shares'),
  createShare: (body) => request('shares', { method: 'POST', body }),
  revokeShare: (token) => request(`shares/${token}`, { method: 'DELETE' }),
  setTags: (id, patch) => request(`files/${id}/tags`, { method: 'PATCH', body: patch }),
  retag: (filter, set) => request('library/retag', { method: 'POST', body: { filter, set } }),
  /** Una misma imagen como carátula de varias pistas; `replace` también cambia las que ya tienen una. */
  assignCover: (ids, image, replace) => {
    const form = new FormData();
    form.set('ids', JSON.stringify(ids)); form.set('replace', replace ? '1' : '0'); form.set('image', image, image.name || 'portada');
    return request('covers/assign', { method: 'POST', body: form });
  },
  /** Imagen de portada de carpetas (por ruta); `replace` también cambia las que ya tienen una. */
  setFolderImages: (paths, image, replace) => {
    const form = new FormData();
    form.set('paths', JSON.stringify(paths)); form.set('replace', replace ? '1' : '0'); form.set('image', image, image.name || 'carpeta.jpg');
    return request('folders/image', { method: 'POST', body: form });
  },
  removeFolderImages: (paths) => request('folders/image', { method: 'DELETE', body: { paths } }),
  retagIds: (ids, set) => request('library/retag', { method: 'POST', body: { ids, set } }),
};

/** Cliente genérico para las funciones (features/*): cada una define sus llamadas en su propia carpeta, no aquí. */
export const http = {
  get: (path, query) => request(path, { query }),
  post: (path, body) => request(path, { method: 'POST', body }),
  put: (path, body) => request(path, { method: 'PUT', body }),
  patch: (path, body) => request(path, { method: 'PATCH', body }),
  delete: (path, body) => request(path, { method: 'DELETE', body }),
};

export const contentUrl = (id, { download = false } = {}) =>
  url(`files/${id}/content`, download ? { download: 1 } : undefined).href;
const COVER_KEY = 'tgd.covers';
let coverStamp = 0;
try { coverStamp = Number(localStorage.getItem(COVER_KEY)) || 0; } catch { /* modo privado */ }
/** Tras cambiar carátulas: las miniaturas se piden de nuevo (la URL cambia). */
export const bumpCovers = () => { coverStamp = Date.now(); try { localStorage.setItem(COVER_KEY, String(coverStamp)); } catch { /* modo privado */ } };
export const thumbUrl = (id) => url(`files/${id}/thumb`, { v: coverStamp ? `2.${coverStamp}` : 2 }).href;
export const folderImageUrl = (folder) => url(`folder-image/${folder.id}`, { v: folder.image }).href;
export const previewUrl = (id) => url(`files/${id}/preview`).href;
/** ZIP de una carpeta (`path`) o de una selección (`ids`). Se descarga navegando a la URL (la cookie de sesión va sola). */
export const zipUrl = ({ path, ids, ticket }) => url('zip', ticket ? { ticket } : ids ? { ids: ids.join(',') } : { path }).href;
export const shareUrl = (token) => new URL(`share/${token}`, document.baseURI).href;

/** Subida con progreso (XHR, porque fetch no expone progreso de subida). */
export async function uploadFile(file, parent, onProgress, name = file.name) {
  try { await file.slice(0, 1).arrayBuffer(); } catch {
    throw new ApiError(0, 'El navegador no puede leer este archivo del disco (¿está en la nube sin descargar o abierto en otro programa?)');
  }
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('path', parent);
    form.append('file', file, name);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url('files').href);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      const data = JSON.parse(xhr.responseText || '{}');
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new ApiError(xhr.status, data.error || `Error ${xhr.status}`, data.code, data.retryAfter));
    };
    xhr.onerror = () => reject(new ApiError(0, `Se cortó la conexión durante la subida (${(file.size / 1048576).toFixed(1)} MB)`));
    xhr.onabort = () => reject(new ApiError(0, 'Subida cancelada'));
    xhr.send(form);
  });
}
