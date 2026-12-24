// Barra inferior del móvil: Archivos, Música, Fotos y Buscar. En escritorio la sustituye el menú lateral.
import { h, fill } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { appState, watch } from '../core/store.js';
import { sectionOf, parentScreen } from '../core/sections.js';
import { navigate, navigateLib } from '../core/router.js';
import { navigateView } from '../core/views.js';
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

export function createTabBar() {
  const el = h('nav', { class: 'tab-bar', 'aria-label': 'Secciones principales' });
  let shown;
  const paint = (s) => {
    const active = sectionOf(s);
    if (active === shown) return;
    shown = active;
    fill(el, TABS.map((t) => h('button', { class: 'tab', type: 'button', 'aria-current': t.id === active ? 'page' : null, onclick: () => press(t) },
      h('span', { class: 'tab-ico' }, icon(t.icon)), h('span', { class: 'tab-label' }, t.label))));
  };
  watch(appState, el, paint);
  paint(appState.get());
  return el;
}
