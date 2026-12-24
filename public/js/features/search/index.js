// Pantalla «Buscar» (pestaña del móvil): búsquedas recientes hasta que se escribe; los resultados los pinta ui/search-results.js.
import { fill } from '../../core/dom.js';
import { registerView, SEARCH_VIEW } from '../../core/views.js';
import { search } from '../../core/drive.js';
import { recentSearches } from '../../core/recent-searches.js';
import { emptyBlock } from '../../ui/empty.js';
import { recentList } from '../../ui/search-bar.js';

function render(el) {
  if (recentSearches().length) fill(el, recentList(search, () => render(el)));
  else fill(el, emptyBlock({ glyph: 'search', title: 'Busca en todo', text: 'Carpetas, canciones, artistas, álbumes, fotos, vídeos y documentos.' }));
}

registerView({
  id: SEARCH_VIEW, label: 'Buscar', icon: 'search',
  title: () => 'Buscar',
  load: async ([q]) => { if (q) search(q); }, // al volver desde un resultado, la búsqueda sigue ahí
  render,
});
