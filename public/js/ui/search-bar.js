// Buscador, bajo la barra superior.
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { appState, watch } from '../core/store.js';
import { search } from '../core/drive.js';
import { searchPlaceholder } from './library-filter.js';

export function renderSearchBar() {
  const input = h('input', {
    class: 'input', type: 'search', placeholder: 'Buscar por nombre de archivo…', 'aria-label': 'Buscar',
    oninput: (e) => search(e.target.value),
  });
  const bar = h('div', { class: 'searchbar' }, h('div', { class: 'search' }, icon('search'), input));
  watch(appState, bar, (s) => {
    if (s.query === '' && input.value) input.value = '';
    const text = searchPlaceholder(s); // en la biblioteca busca por etiquetas; en carpetas, por nombre de archivo
    if (input.placeholder !== text) { input.placeholder = text; input.setAttribute('aria-label', text.replace('…', '')); }
  });
  return bar;
}
