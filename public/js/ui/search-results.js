// Resultados de la búsqueda única, agrupados: carpetas, artistas, álbumes, canciones, fotos, vídeos y documentos.
import { h } from '../core/dom.js';
import { SEARCH_SCOPES } from '../core/search-scopes.js';
import { rememberSearch } from '../core/recent-searches.js';
import { explorerBars } from '../core/explorer-ext.js';
import { isActive } from '../features/filters/predicates.js';
import { albumCard, artistCard } from './cards.js';
import { emptyBlock } from './empty.js';
import { listHead } from './list-head.js';
import { searchScope } from './search-scope.js';
import { setSearchScope } from '../core/drive.js';

const KINDS = [['audio', 'Canciones'], ['image', 'Fotos'], ['video', 'Vídeos'], ['file', 'Documentos']];

export function renderResults(container, s, { files, folderGrid, fileList }) {
  const filtering = s.filters ? isActive(s.filters) : false; // con filtros de archivo puestos solo se enseñan archivos
  const found = filtering || !s.found ? { folders: [], albums: [], artists: [] } : s.found;
  const title = (text) => container.append(h('h2', { class: 'section-title' }, text));
  const music = s.searchIn === 'album' || s.searchIn === 'artist'; // ahí todo son canciones: el filtro por tipo sobra
  container.append(searchScope(), ...(s.results.length && (!music || filtering) ? explorerBars(s) : []));
  if (!files.length && !found.folders.length && !found.albums.length && !found.artists.length) {
    const label = SEARCH_SCOPES.find(([id]) => id === s.searchIn)?.[1].toLowerCase();
    container.append(emptyBlock({ glyph: 'search', title: 'Sin resultados', text: filtering ? 'Cambia o quita algún filtro para ver más.' : s.searchIn === 'all' ? 'Prueba con otro nombre o una parte del mismo.' : `Nada en ${label} con ese texto.`,
      actions: !filtering && s.searchIn !== 'all' ? [{ label: 'Buscar en todo', icon: 'search', primary: true, run: () => setSearchScope('all') }] : undefined }));
    return;
  }
  if (found.folders.length) { title('Carpetas'); container.append(folderGrid(found.folders, s.view)); }
  if (found.artists.length) { title('Artistas'); container.append(h('div', { class: 'cards cards-row', role: 'list' }, found.artists.map(artistCard))); }
  if (found.albums.length) { title('Álbumes'); container.append(h('div', { class: 'cards cards-row', role: 'list' }, found.albums.map((a) => albumCard(a)))); }
  let head = s.view === 'list';
  for (const [kind, label] of KINDS) {
    const group = files.filter((f) => f.kind === kind);
    if (!group.length) continue;
    title(label);
    if (head) { container.append(listHead(s.sort)); head = false; }
    fileList(container, group, s.view);
  }
}

// Abrir cualquier resultado guarda la búsqueda entre las recientes
document.addEventListener('click', (e) => {
  if (!e.target.closest?.('.content.has-results .tile, .content.has-results .sleeve, .content.has-results .card')) return;
  const input = document.querySelector('.search input');
  if (input?.value) rememberSearch(input.value);
}, true);
