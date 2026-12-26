// Análisis de las canciones pendientes, una tras otra, mientras la app está abierta. Descarga cada canción entera: gasta datos.
import { h, fill } from '../../core/dom.js';
import { api } from '../../core/api.js';
import { insightsApi } from '../music-analysis/api.js';
import { measure, canMeasure } from '../music-analysis/measure.js';

let running = null; // { done, total, failed, controller }
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());

async function run() {
  const controller = new AbortController();
  running = { done: 0, failed: 0, total: 0, controller };
  emit();
  try {
    for (let round = 0; round < 50 && !controller.signal.aborted; round += 1) {
      const { ids, total } = await insightsApi.pending(200);
      if (!round) running.total = total;
      const todo = ids.filter((id) => !running.skip?.has(id)).slice(0, 25);
      if (!todo.length) break;
      for (const file of (await api.lookup(todo)).files) {
        if (controller.signal.aborted) break;
        const ok = canMeasure(file) && await measure(file, controller.signal);
        if (ok) running.done += 1; else { running.failed += 1; (running.skip ??= new Set()).add(file.id); }
        emit();
      }
    }
  } finally { running = null; emit(); }
}

/** Panel con el estado del análisis y el botón para lanzarlo o pararlo. `pending`: { total, done } del servidor. */
export function bulkPanel(pending) {
  const box = h('section', { class: 'pg-panel' });
  let mounted = false;
  const paint = () => {
    if (mounted && !box.isConnected) { listeners.delete(paint); return; } // la página ya no está
    mounted = true;
    const r = running;
    fill(box, h('h2', {}, 'Análisis de canciones'),
      h('p', { class: 'pg-hint' }, r
        ? `Analizando… ${r.done + r.failed} de ${r.total}${r.failed ? ` (${r.failed} no se pudieron leer)` : ''}. Puedes seguir usando la app; se para si la cierras.`
        : `${pending.done.toLocaleString('es-ES')} canciones medidas · ${pending.total.toLocaleString('es-ES')} pendientes. Cada canción se mide sola la primera vez que suena; aquí puedes medir todas de una vez (descarga cada canción entera: mejor con wifi).`),
      r ? h('progress', { class: 'bulk-progress', max: r.total || 1, value: r.done + r.failed }) : null,
      r ? h('button', { class: 'btn', type: 'button', onclick: () => r.controller.abort() }, 'Parar')
        : h('button', { class: 'btn btn-primary', type: 'button', disabled: !pending.total, onclick: run }, 'Analizar pendientes'));
  };
  listeners.add(paint);
  paint();
  return box;
}
