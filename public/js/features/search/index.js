// Pantalla «Buscar» (pestaña del móvil): búsquedas recientes hasta que se escribe; los resultados los pinta ui/search-results.js.
import { h, fill } from '../../core/dom.js';
import { registerView, SEARCH_VIEW } from '../../core/views.js';
import { search } from '../../core/drive.js';
import { recentSearches } from '../../core/recent-searches.js';
import { emptyBlock } from '../../ui/empty.js';
import { recentList } from '../../ui/search-bar.js';
import { searchScope } from '../../ui/search-scope.js';

function render(el) {
  const scope = searchScope(() => render(el)); // se puede elegir antes de escribir
  if (recentSearches().length) fill(el, h('div', {}, scope, recentList(search, () => render(el))));
  else fill(el, scope, emptyBlock({ glyph: 'search', title: 'Busca en todo', text: 'Carpetas, canciones, artistas, álbumes, fotos, vídeos y documentos.' }));
}

registerView({
  id: SEARCH_VIEW, label: 'Buscar', icon: 'search',
  title: () => 'Buscar',
  load: async ([q]) => { if (q) search(q); }, // al volver desde un resultado, la búsqueda sigue ahí
  render,
});
