// Buscador. En escritorio está siempre en la barra superior; en el móvil aparece en la pestaña «Buscar» y, dentro de Música,
// con el botón de la lupa (ahí filtra la lista por sus etiquetas).
import { h, fill } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { appState, watch } from '../core/store.js';
import { search } from '../core/drive.js';
import { navigateView, SEARCH_VIEW } from '../core/views.js';
import { recentSearches, rememberSearch, clearRecentSearches } from '../core/recent-searches.js';
import { searchPlaceholder } from './library-filter.js';

export const compact = () => matchMedia('(max-width: 900px)').matches;
let input = null;

/** Lleva el foco al buscador; en el móvil abre antes su pantalla (en el mismo toque, para que iOS saque el teclado). */
export function focusSearch() {
  if (!input) return;
  if (compact() && document.body.dataset.section !== SEARCH_VIEW) { document.body.dataset.section = SEARCH_VIEW; navigateView(SEARCH_VIEW); }
  input.focus(); input.select();
}

/** En Música (móvil): muestra u oculta el buscador; al ocultarlo se quita el filtro. */
export function toggleFind() {
  const open = document.body.classList.toggle('find-open');
  if (open) input.focus(); else { input.blur(); search(''); }
}

/** Lista de búsquedas recientes. `run(texto)` repite una. */
export function recentList(run, onClear) {
  return h('div', { class: 'recent' },
    h('div', { class: 'recent-head' }, h('strong', {}, 'Búsquedas recientes'), h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { clearRecentSearches(); onClear(); } }, 'Borrar')),
    recentSearches().map((q) => h('button', { class: 'recent-item', type: 'button', onclick: () => run(q) }, icon('search'), h('span', {}, q))));
}

export function renderSearchBar() {
  const recent = h('div', { class: 'search-recent', hidden: true, onpointerdown: (e) => e.preventDefault() }); // sin quitar el foco al campo
  const syncRecent = () => {
    const show = document.activeElement === input && !input.value && appState.get().section !== 'library' && !compact() && recentSearches().length > 0;
    recent.hidden = !show;
    if (show) fill(recent, recentList((q) => { search(q); recent.hidden = true; }, syncRecent));
  };
  input = h('input', {
    class: 'input', type: 'search', placeholder: 'Buscar…', 'aria-label': 'Buscar', enterkeyhint: 'search', autocomplete: 'off',
    oninput: (e) => { search(e.target.value); syncRecent(); }, onfocus: syncRecent, onblur: () => { recent.hidden = true; },
    onkeydown: (e) => {
      if (e.key === 'Enter') { if (appState.get().section !== 'library') rememberSearch(input.value); if (compact()) input.blur(); }
      if (e.key === 'Escape') input.blur();
    },
  });
  const bar = h('div', { class: 'searchbar', role: 'search' }, h('div', { class: 'search' }, icon('search'), input, h('kbd', { class: 'search-key', 'aria-hidden': 'true' }, /Mac/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'), recent));
  let section = appState.get().section;
  watch(appState, bar, (s) => {
    if (s.query !== input.value) input.value = s.query;
    if (s.section !== section) { section = s.section; document.body.classList.remove('find-open'); }
    const text = searchPlaceholder(s); // en la biblioteca filtra por etiquetas; en el resto busca en todo
    if (input.placeholder !== text) { input.placeholder = text; input.setAttribute('aria-label', text.replace('…', '')); }
  });
  return bar;
}
