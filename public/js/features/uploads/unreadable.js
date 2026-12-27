// Aviso cuando parte de lo soltado no se pudo leer del disco: qué es, por qué suele pasar y si se sube el resto.
import { h } from '../../core/dom.js';
import { dialog } from '../../ui/modal.js';

const SHOWN = 8;

/** Devuelve true si se debe seguir con lo que sí se leyó. */
export async function confirmUnreadable(failed, readable) {
  const extra = failed.length - SHOWN;
  const ok = await dialog({
    title: failed.length === 1 ? 'No se pudo leer 1 elemento' : `No se pudieron leer ${failed.length} elementos`,
    content: h('div', { class: 'dup-info' },
      h('ul', { class: 'unread-list' }, failed.slice(0, SHOWN).map((f) => h('li', {}, `${f.rel}${f.folder ? '/ (carpeta entera)' : ''} · ${f.reason}`)),
        extra > 0 ? h('li', {}, `… y ${extra} más`) : null),
      h('p', { class: 'muted' }, 'Suele pasar si la ruta completa es muy larga (en Windows, más de 260 caracteres), si el archivo está en la nube sin descargar o si otro programa lo tiene abierto.'),
      h('p', {}, readable ? `El resto (${readable.toLocaleString('es-ES')} ${readable === 1 ? 'archivo' : 'archivos'}) se puede subir ya.` : 'No queda nada más que subir.')),
    confirmLabel: readable ? 'Subir el resto' : 'Entendido',
    hideCancel: !readable,
    onConfirm: () => true,
  });
  return Boolean(ok) && readable > 0;
}
