// Subpestañas del móvil: dentro de Música (álbumes, artistas…) y de Fotos. En los detalles (un álbum, un artista) no se muestran.
import { h, fill } from '../core/dom.js';
import { appState, watch } from '../core/store.js';
import { indicator, indicatorRect } from '../core/motion.js';
import { sectionOf, parentScreen } from '../core/sections.js';
import { navigateLib } from '../core/router.js';
import { navigateView } from '../core/views.js';

const lib = (view, label) => ({ label, active: (s) => s.section === 'library' && s.lib.view === view, go: () => navigateLib(view) });
const page = (id, label) => ({ label, active: (s) => s.section === 'page' && s.page.id === id, go: () => navigateView(id) });
const TABS = {
  music: [lib('albums', 'Álbumes'), lib('artists', 'Artistas'), lib('genres', 'Géneros'), lib('playlists', 'Listas'), lib('offline', 'Sin conexión'), page('revision', 'Revisión')],
  photos: [page('fotos', 'Todas'), page('albumes-fotos', 'Álbumes')],
};

export function createSectionTabs() {
  const el = h('nav', { class: 'section-tabs', 'aria-label': 'Apartados' });
  let shown = null;
  const paint = (s) => {
    const tabs = s.results === null && !parentScreen(s) ? TABS[sectionOf(s)] : null;
    el.hidden = !tabs;
    const key = tabs ? tabs.find((t) => t.active(s))?.label : null;
    if (!tabs || key === shown) { if (!tabs) shown = null; return; }
    const from = indicatorRect(el, 'tab-ind');
    fill(el, tabs.map((t) => h('button', { class: 'section-tab', type: 'button', 'aria-current': t.active(s) ? 'page' : null, onclick: t.go }, t.label)));
    indicator(el, '.section-tab[aria-current="page"]', 'tab-ind', from, { bounce: false });
    const active = el.querySelector('[aria-current="page"]');
    if (active) el.scrollTo({ left: active.offsetLeft - (el.clientWidth - active.offsetWidth) / 2, behavior: shown ? 'smooth' : 'instant' });
    shown = key;
  };
  watch(appState, el, paint); // al instante: el indicador se desliza en cuanto se toca
  paint(appState.get());
  return el;
}
