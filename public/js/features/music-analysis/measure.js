// Mide una canción: decodificación compartida (players/decode.js), reducción a mono en este hilo y cálculo en un worker.
import { canDecode, decodeTrack } from '../../players/decode.js';
import { monoDown } from './core.js';
import { insightsApi } from './api.js';
import { rememberAnalysis } from './store.js';

export const MAX_BYTES = 30 * 1024 * 1024;
let worker = null;
let seq = 0;
const waiting = new Map();

function run(channels, sampleRate) {
  if (!worker) {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => { const job = waiting.get(e.data.id); waiting.delete(e.data.id); if (e.data.error) job?.reject(new Error(e.data.error)); else job?.resolve(e.data.result); };
    worker.onerror = () => { waiting.forEach((j) => j.reject(new Error('worker'))); waiting.clear(); worker = null; };
  }
  const id = (seq += 1);
  return new Promise((resolve, reject) => { waiting.set(id, { resolve, reject }); worker.postMessage({ id, channels, sampleRate }, channels.map((c) => c.buffer)); });
}

export const canMeasure = (file) => canDecode(file, MAX_BYTES) && typeof Worker === 'function';

/** Mide y guarda (en el servidor y aquí). Devuelve el análisis o null. */
export async function measure(file, signal) {
  if (!canMeasure(file)) return null;
  const audio = await decodeTrack(file, signal);
  if (!audio || signal?.aborted) return null;
  const channels = Array.from({ length: Math.min(2, audio.numberOfChannels) }, (_, i) => audio.getChannelData(i));
  const { samples, rate } = monoDown(channels, audio.sampleRate); // 4 veces menos datos que pasar al worker
  try {
    const result = await run([samples], rate);
    if (signal?.aborted) return null;
    const saved = await insightsApi.saveAnalysis(file.id, result).catch(() => ({ ...result, measured: true }));
    rememberAnalysis(file.id, saved);
    return saved;
  } catch { return null; }
}
