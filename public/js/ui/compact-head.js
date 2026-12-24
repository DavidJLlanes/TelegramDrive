// Cabecera del móvil: al bajar, el título de la página pasa a la barra superior y el contenido gana ese espacio.
import { h, fill } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { appState, watch } from '../core/store.js';
import { parentScreen } from '../core/sections.js';

let title = null;

/** Título pequeño de la barra superior (lo rellena la cabecera de página). */
export function topTitle() {
  title = h('span', { class: 'top-title', 'aria-hidden': 'true' });
  return title;
}
export const setTopTitle = (text) => { if (title) title.textContent = text; };

/** Logo en la raíz de cada sección; «‹ nivel superior» en el resto. */
export function topLead() {
  const el = h('div', { class: 'top-lead' });
  const logo = h('span', { class: 'brand-mark' }, h('img', { src: 'icons/icon-96.png', alt: '', width: 36, height: 36 }));
  let shown;
  const paint = (s) => {
    const up = parentScreen(s);
    const key = up?.label ?? '';
    if (key === shown) { el.onclick = up ? () => parentScreen(appState.get())?.run() : null; return; }
    shown = key;
    el.onclick = up ? () => parentScreen(appState.get())?.run() : null;
    fill(el, up ? h('button', { class: 'top-back', type: 'button', 'aria-label': `Volver a ${up.label}` }, icon('chevronLeft'), h('span', {}, up.label)) : logo);
  };
  watch(appState, el, paint);
  paint(appState.get());
  return el;
}

let tracking = false;
export function trackScroll() {
  if (tracking) return;
  tracking = true;
  let queued = false;
  const update = () => {
    queued = false;
    const heading = document.querySelector('.page-title h1');
    const bar = document.querySelector('.head');
    if (!heading || !bar) return;
    document.body.classList.toggle('title-in', heading.getBoundingClientRect().bottom < bar.getBoundingClientRect().bottom - 4);
    document.body.classList.toggle('scrolled', scrollY > 8);
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  addEventListener('scroll', ask, { passive: true });
  addEventListener('resize', ask);
  appState.subscribe(ask);
}
