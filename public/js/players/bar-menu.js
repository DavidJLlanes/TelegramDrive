// Menú «⋯» de la barra del reproductor: lo que no se usa a cada momento. Las funciones añaden aquí sus entradas.
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { openMenu } from '../ui/menu.js';

const extra = [];
/** `item`: { label, icon, run }, en el formato de ui/menu.js. */
export const addPlayerMenuItem = (item) => { extra.push(item); };

export const playerMenuButton = (items) => h('button', {
  class: 'btn btn-icon', type: 'button', 'aria-label': 'Más opciones del reproductor', 'aria-haspopup': 'menu', onclick: (e) => openMenu(e.currentTarget, [...extra, 'sep', ...items]),
}, icon('dots'));
