// Descarga y decodifica una canción entera fuera de la salida de audio (OfflineAudioContext: no afecta a lo que suena).
// La comparten la forma de onda y el análisis (BPM, tono, volumen): si ambos la piden a la vez, se descarga una sola vez.
// La descarga se cancela solo cuando todos los que la esperaban se han ido (p. ej. al cambiar de canción).
import { contentUrl } from '../core/api.js';

const inflight = new Map(); // id → { promise, controller, users }
const undecodable = new Set(); // archivos que el navegador no sabe decodificar: no se vuelven a descargar en esta sesión

export const canDecode = (file, maxBytes) => file?.kind === 'audio' && file.size > 0 && file.size <= maxBytes
  && !navigator.connection?.saveData && Boolean(window.OfflineAudioContext || window.webkitOfflineAudioContext) && !undecodable.has(file.id);

function decode(buffer) {
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ctx = new Offline(1, 1, 44100);
  // Forma con callbacks (Safari antiguo); en los navegadores actuales además devuelve una promesa que también se rechaza: se silencia.
  return new Promise((resolve, reject) => { ctx.decodeAudioData(buffer, resolve, reject)?.catch?.(() => {}); });
}

/** AudioBuffer de `file` (o null si no se puede). `signal` deja de esperar (y cancela si nadie más espera). */
export function decodeTrack(file, signal) {
  let job = inflight.get(file.id);
  if (!job) {
    const controller = new AbortController();
    job = { controller, users: 0 };
    job.promise = fetch(contentUrl(file.id), { credentials: 'same-origin', signal: controller.signal })
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => (buf ? decode(buf).catch(() => { undecodable.add(file.id); return null; }) : null))
      .catch(() => null)
      .finally(() => inflight.delete(file.id));
    inflight.set(file.id, job);
  }
  job.users += 1;
  const current = job;
  return new Promise((resolve) => {
    let done = false;
    const leave = () => {
      if (done) return;
      done = true; current.users -= 1;
      if (current.users <= 0) current.controller.abort();
      resolve(null);
    };
    signal?.addEventListener('abort', leave, { once: true });
    current.promise.then((audio) => { if (done) return; done = true; current.users -= 1; signal?.removeEventListener('abort', leave); resolve(audio); });
  });
}
