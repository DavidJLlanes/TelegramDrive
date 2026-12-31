// El separador en sí: línea, nombre y línea. Lo usan la pantalla de carpetas y la vista previa del editor.
import { h } from '../../core/dom.js';
import { paintColor } from '../../ui/folder-styles-data.js';

/** `look`: { name, line, title, align, color }. `tag`: etiqueta del nombre (h2 en pantalla, span en las muestras). */
export function separator(look, { tag = 'h2', extra = null } = {}) {
  const el = h('div', { class: `fsep line-${look.line} title-${look.title} align-${look.align}${look.name ? '' : ' unnamed'}` },
    h('i', { class: 'fsep-line', 'aria-hidden': 'true' }),
    look.name ? h(tag, { class: 'fsep-title' }, look.name) : null,
    look.name ? h('i', { class: 'fsep-line', 'aria-hidden': 'true' }) : null, extra);
  if (paintColor(el, look.color)) el.classList.add('toned');
  return el;
}
