// Lanzadores de reproducción: por carpeta (con subcarpetas) o por etiquetas.
import { api } from './api.js';
import { playList } from '../players/audio-player.js';
import { toast, toastError } from '../ui/toast.js';

const MAX_QUEUE = 5000; // más pesaría decenas de MB y agotaría la memoria del móvil; con «Aleatorio» cambia cada vez

async function start(loader, empty, options) {
  try {
    const { files, total } = await loader({ limit: MAX_QUEUE, ...(options.shuffle ? { random: 1 } : {}) });
    if (!files.length) { toast(empty); return; }
    if (total > files.length) toast(`Suenan ${files.length.toLocaleString('es-ES')} de ${total.toLocaleString('es-ES')} canciones${options.shuffle ? ' elegidas al azar' : ' (las primeras)'}`);
    playList(files, options);
  } catch (err) { toastError(err); }
}

export const playFolder = (path, options = {}) =>
  start((o) => api.queue(path, true, o), 'No hay música en esta carpeta', options);

/** filter: { artist?, album?, genre? } */
export const playTagged = (filter, options = {}) =>
  start((o) => api.tracks({ ...filter, ...o }), 'No hay canciones con esas etiquetas', options);
