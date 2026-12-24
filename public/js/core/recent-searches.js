// Últimas búsquedas, guardadas solo en este dispositivo. Se borran al cerrar sesión.
const KEY = 'tgd.recent';
const MAX = 8;

export function recentSearches() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter((q) => typeof q === 'string').slice(0, MAX) : [];
  } catch { return []; }
}

const write = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* modo privado */ } };

export function rememberSearch(text) {
  const q = text.trim();
  if (q.length < 2) return;
  write([q, ...recentSearches().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, MAX));
}

export const clearRecentSearches = () => { try { localStorage.removeItem(KEY); } catch { /* modo privado */ } };
