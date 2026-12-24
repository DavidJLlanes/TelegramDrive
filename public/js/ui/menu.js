// Menús: junto a su botón en escritorio y como hoja inferior en el móvil (se cierra arrastrándola o tocando fuera).
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { leave } from '../core/motion.js';
import { trapFocus } from '../core/focus-trap.js';
import { dragToClose } from './sheet-drag.js';

let current = null;
let currentAnchor = null;
let isSheet = false;
let openedAt = 0;
let scrollAtOpen = 0;

export const sheetMode = () => matchMedia('(max-width: 700px), (pointer: coarse) and (max-height: 500px)').matches;

export function closeMenu() {
  if (!current) return;
  leave(current);
  currentAnchor?.setAttribute('aria-expanded', 'false');
  if (isSheet && currentAnchor?.isConnected) (currentAnchor.matches('button, [tabindex]') ? currentAnchor : currentAnchor.querySelector('[tabindex]'))?.focus({ preventScroll: true });
  current = null; currentAnchor = null;
}
// Pulsar fuera cierra; pulsar el botón que lo abrió lo gestiona openMenu (interruptor), así que aquí se ignora. La hoja tiene su propio fondo.
document.addEventListener('pointerdown', (e) => {
  if (!current || isSheet || current.contains(e.target) || currentAnchor?.contains(e.target)) return;
  closeMenu();
}, true);
document.addEventListener('keydown', (e) => e.key === 'Escape' && closeMenu());
window.addEventListener('hashchange', closeMenu); // «atrás» con un menú abierto: no se queda sobre la pantalla nueva
// Desplazar o girar la pantalla cierra el menú; los pequeños ajustes que hace iOS justo al tocar, no.
window.addEventListener('scroll', () => { if (current && !isSheet && Date.now() - openedAt > 350 && Math.abs(scrollY - scrollAtOpen) > 12) closeMenu(); }, true);
window.addEventListener('resize', () => { if (current && !isSheet && Date.now() - openedAt > 350) closeMenu(); });

const run = (item) => () => { closeMenu(); item.run(); };
const menuItem = (item) => (item === 'sep' ? h('div', { class: 'menu-sep', role: 'separator' }) : h('button', {
  class: `menu-item${item.danger ? ' danger' : ''}`, role: item.checked === undefined ? 'menuitem' : 'menuitemradio', 'aria-checked': item.checked === undefined ? null : String(item.checked), type: 'button', onclick: run(item),
}, icon(item.icon), h('span', { class: 'menu-label' }, item.label), item.checked ? icon('check', 'menu-check') : null));

/** Quita separadores al principio, al final y repetidos (quedan al apartar elementos a otra zona de la hoja). */
const tidy = (items) => items.filter((it, i, all) => it !== 'sep' || (i > 0 && all[i - 1] !== 'sep' && all.slice(i + 1).some((x) => x !== 'sep')));

function sheetItems(items) {
  const quick = items.filter((i) => i.quick).slice(0, 5);
  const extra = items.filter((i) => i.more);
  const main = tidy(items.filter((i) => !quick.includes(i) && !i.more));
  const expand = extra.length ? h('button', { class: 'menu-item', type: 'button', role: 'menuitem', 'aria-expanded': 'false', onclick: (e) => e.currentTarget.replaceWith(...extra.map(menuItem)) },
    icon('dots'), h('span', { class: 'menu-label' }, 'Más opciones')) : null;
  const rows = main.map(menuItem);
  const danger = main.findIndex((i) => i.danger); // «Más opciones» va antes de lo peligroso, que siempre cierra la hoja
  if (expand) rows.splice(danger < 0 ? rows.length : Math.max(0, main[danger - 1] === 'sep' ? danger - 1 : danger), 0, expand);
  return [
    quick.length ? h('div', { class: 'sheet-quick', role: 'group', 'aria-label': 'Accesos rápidos' }, quick.map((i) => h('button', { class: 'sheet-act', type: 'button', role: 'menuitem', 'aria-label': i.label, onclick: run(i) },
      h('span', { class: 'sheet-ico' }, icon(i.icon)), h('span', {}, i.quick)))) : null,
    h('div', { class: 'sheet-list', role: 'group', 'aria-label': 'Opciones' }, rows),
  ];
}

function openSheet(content, head, role = 'menu') {
  const grab = h('div', { class: 'sheet-top' }, h('i', { class: 'sheet-grab', 'aria-hidden': 'true' }),
    head?.title ? h('div', { class: 'sheet-head' }, head.art ? h('div', { class: 'sheet-art' }, head.art) : null,
      h('div', { class: 'sheet-names' }, h('strong', {}, head.title), head.sub ? h('span', {}, head.sub) : null)) : null);
  const sheet = h('div', { class: 'menu sheet', tabindex: -1 }, grab,
    h('div', { class: 'sheet-body', role: role === 'menu' ? 'menu' : null }, content));
  const wrap = h('div', { class: `sheet-wrap${head?.dock ? ' docked' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': head?.title ?? 'Opciones', onclick: (e) => e.target === wrap && closeMenu() }, sheet,
    head?.dock ? h('button', { class: 'sheet-dock', type: 'button', 'aria-label': 'Cerrar el menú', onclick: closeMenu }, h('span', { class: 'sheet-x' }, icon('close'))) : null);
  document.body.append(wrap);
  dragToClose(sheet, grab, closeMenu);
  trapFocus(wrap);
  sheet.focus({ preventScroll: true });
  return wrap;
}

function place(menu, anchor) {
  const a = anchor.getBoundingClientRect();
  const m = { width: menu.offsetWidth, height: menu.offsetHeight }; // tamaño real: el rectángulo visual sale menor por la animación de entrada (escala)
  const left = Math.max(8, Math.min(a.right - m.width, innerWidth - m.width - 8));
  const top = a.bottom + m.height + 8 > innerHeight ? Math.max(8, a.top - m.height - 4) : a.bottom + 4;
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  menu.style.transformOrigin = `${a.left + a.width / 2 - left}px ${a.top + a.height / 2 - top}px`; // crece desde su botón
}

function begin(anchor) {
  const again = current && currentAnchor === anchor;
  closeMenu();
  if (again) return false;
  currentAnchor = anchor;
  anchor.setAttribute('aria-expanded', 'true');
  openedAt = Date.now(); scrollAtOpen = scrollY; isSheet = sheetMode();
  return true;
}

/**
 * items: [{ label, icon, run, danger, checked, quick, more }] | 'sep'. Se ancla al botón `anchor`; volver a pulsarlo lo cierra.
 * Solo en la hoja del móvil: `quick` (texto corto) lo sube a la fila de accesos rápidos, `more` lo guarda en «Más opciones»
 * y `head` ({ title, sub, art }) es la cabecera; `head.dock` pone una ✕ justo donde está el botón «Menú» de la barra inferior,
 * en la misma fila que la última opción.
 */
export function openMenu(anchor, items, head) {
  if (!begin(anchor)) return;
  if (isSheet) { current = openSheet(sheetItems(items), head); return; }
  const menu = h('div', { class: 'menu', role: 'menu' }, items.map(menuItem));
  document.body.append(menu);
  place(menu, anchor);
  [...menu.children].forEach((item, i) => item.style.setProperty('--i', Math.min(i, 10)));
  menu.querySelector('button')?.focus({ preventScroll: true }); // sin desplazar la página (en iOS cerraba el menú)
  current = menu;
}

/** Panel con contenido propio (filtros…): hoja en el móvil, ventana junto al botón en escritorio. */
export function openPanel(anchor, title, content) {
  if (!begin(anchor)) return;
  if (isSheet) { current = openSheet(content, { title }, 'dialog'); return; }
  const panel = h('div', { class: 'menu menu-panel', role: 'dialog', 'aria-label': title }, content);
  document.body.append(panel);
  place(panel, anchor);
  current = panel;
}
