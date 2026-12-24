// Barra inferior del móvil: Archivos, Música, Fotos, Buscar y Menú (el mismo de la barra superior, al alcance del pulgar). En escritorio la sustituye el menú lateral.
import { h, fill } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { appState, watch } from '../core/store.js';
import { sectionOf, parentScreen } from '../core/sections.js';
import { navigate, navigateLib } from '../core/router.js';
import { navigateView } from '../core/views.js';
import { openAppMenu, menuLines } from './app-menu.js';
import { focusSearch } from './search-bar.js';

const TABS = [
  { id: 'files', label: 'Archivos', icon: 'folder', go: () => navigate('/') },
  { id: 'music', label: 'Música', icon: 'music', go: () => navigateLib('albums') },
  { id: 'photos', label: 'Fotos', icon: 'image', go: () => navigateView('fotos') },
  { id: 'search', label: 'Buscar', icon: 'search', go: () => focusSearch() },
];

/** Tocar la sección en la que ya se está vuelve a su raíz y, si ya era la raíz, sube arriba del todo. */
function press(tab) {
  const s = appState.get();
  if (sectionOf(s) === tab.id && !parentScreen(s) && tab.id !== 'search') { scrollTo({ top: 0, behavior: 'smooth' }); if (tab.id !== 'music') return; }
  tab.go();
}

export function createTabBar({ onLogout }) {
  const el = h('nav', { class: 'tab-bar', 'aria-label': 'Secciones principales' });
  let shown;
  const menu = h('button', { class: 'tab tab-menu', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => openAppMenu(menu, onLogout, { dock: true }) },
    h('span', { class: 'tab-ico' }, menuLines()), h('span', { class: 'tab-label' }, 'Menú'));
  const paint = (s) => {
    const active = sectionOf(s);
    if (active === shown) return;
    shown = active;
    fill(el, TABS.map((t) => h('button', { class: 'tab', type: 'button', 'aria-current': t.id === active ? 'page' : null, onclick: () => press(t) },
      h('span', { class: 'tab-ico' }, icon(t.icon)), h('span', { class: 'tab-label' }, t.label))), menu);
  };
  watch(appState, el, paint);
  paint(appState.get());
  return el;
}
