// Análisis conocidos en este dispositivo (BPM, tono, ganancia), para aplicarlos al instante sin preguntar al servidor.
const KEY = 'tgd.analysis';
const MAX = 3000;
let cache = null;
const listeners = new Set();

const load = () => {
  if (cache) return cache;
  try { cache = new Map(Object.entries(JSON.parse(localStorage.getItem(KEY) || '{}'))); } catch { cache = new Map(); }
  return cache;
};
const persist = () => {
  const all = load();
  while (all.size > MAX) all.delete(all.keys().next().value);
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(all))); } catch { /* sin espacio */ }
};

/** { bpm, tone, gain, measured } o null. */
export const knownAnalysis = (id) => load().get(String(id)) ?? null;

export function rememberAnalysis(id, a) {
  const value = { bpm: Number(a.bpm) || 0, tone: a.tone || '', gain: Number(a.gain) || 0, measured: Boolean(a.measured) };
  const all = load();
  all.delete(String(id)); all.set(String(id), value);
  persist();
  listeners.forEach((fn) => fn(Number(id), value));
}

/** Avisa cuando se conoce el análisis de una canción. */
export const onAnalysis = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
