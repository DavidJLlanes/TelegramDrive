import { h, clear } from '../core/dom.js';
import { emptyBlock, failedBlock, skeletons } from './empty.js';
import { icon } from '../core/icons.js';
import { appState } from '../core/store.js';
import { loadMore, loadPath } from '../core/drive.js';
import { syncNow } from './sync-now.js';
import { pickFiles } from '../features/uploads/index.js';
import { applyFileFilters, explorerBars } from '../core/explorer-ext.js';
import { createFolder } from './actions.js';
import { chunkedList } from './chunked-list.js';
import { fileCard, folderCard } from './explorer-cards.js';
import { listHead } from './list-head.js';
import { markPlaying, markSelected } from './live-marks.js';
import { renderResults } from './search-results.js';
import { folderSections } from '../features/folder-groups/layout.js';
import { selecting } from './selection.js';
import { sortFiles } from './sorting.js';

let live = []; // listas virtualizadas en pantalla, para soltarlas al repintar
let main = null; // la de la carpeta actual: { list, files }, que crece con el scroll

/** ¿La raíz sale vacía pero hay archivos indexados? Entonces faltan las carpetas en el índice, no los archivos. */
export const foldersMissing = (s) => s.path === '/' && !s.folders.length && !s.files.length && s.stats?.files > 0;

function emptyState(s) {
  if (s.failed) return failedBlock(s.failed, () => loadPath(s.path));
  if (foldersMissing(s)) return emptyBlock({
    glyph: 'refresh', title: 'Faltan tus carpetas en el índice',
    text: `Tus ${s.stats.files.toLocaleString('es-ES')} archivos siguen en Telegram, pero la app no encuentra sus carpetas. Sincroniza para volver a leerlas.`,
    actions: [{ label: 'Sincronizar', icon: 'refresh', primary: true, run: syncNow }],
  });
  return emptyBlock({
    glyph: 'cloud', title: s.path === '/' ? 'Tu unidad está vacía' : 'Esta carpeta está vacía',
    text: 'Arrastra archivos aquí o súbelos desde tu dispositivo. También puedes crear una carpeta.',
    actions: [{ label: 'Subir archivos', icon: 'upload', primary: true, run: () => pickFiles() }, { label: 'Nueva carpeta', icon: 'folderPlus', run: createFolder }],
  });
}

const noFilterMatch = () => h('div', { class: 'empty' }, icon('search'), h('strong', {}, 'Nada coincide con los filtros'), h('span', {}, 'Cambia o quita algún filtro para ver más archivos.'));

/** Lista de archivos virtualizada, ya colocada en `container`. */
function fileList(container, files, view) {
  const ref = { files };
  ref.list = chunkedList({ className: `tiles view-${view}`, view, make: (f) => fileCard(f, () => ref.files) });
  container.append(ref.list.el);
  ref.list.append(files);
  live.push(ref.list);
  return ref;
}

const folderGrid = (folders, view) => h('div', { class: `sleeves view-${view}`, role: 'list' }, folders.map(folderCard));

/** Suelta los observadores de lo que hubiera pintado (también al pasar a otra sección). */
export function releaseExplorer() {
  live.forEach((l) => l.destroy());
  live = []; main = null;
  observer?.disconnect();
}

export function renderExplorer(container) {
  const s = appState.get();
  releaseExplorer();
  clear(container);
  container.classList.toggle('selecting', selecting(s));
  if (s.loading && s.results === null) {
    container.append(h('div', { class: `tiles view-${s.view}` }, skeletons(s.view === 'list' ? 'row' : 'tile')));
    return;
  }
  if (s.results !== null) {
    const all = sortFiles(s.results, s.sort);
    renderResults(container, s, { files: applyFileFilters(all, s), folderGrid, fileList });
    return;
  }
  const files = applyFileFilters(s.files, s); // el servidor ya las ordena
  if (!s.files.length && !s.folders.length) { container.append(emptyState(s)); return; }
  container.append(...explorerBars(s));
  if (!files.length && !s.folders.length) { container.append(noFilterMatch()); return; }

  const both = s.folders.length > 0 && files.length > 0;
  if (s.folders.length) {
    if (both) container.append(h('h2', { class: 'section-title' }, 'Carpetas'));
    container.append(...folderSections(s, (folders) => folderGrid(folders, s.view)));
  }
  if (files.length) {
    if (both) container.append(h('h2', { class: 'section-title' }, 'Archivos'));
    if (s.view === 'list') container.append(listHead(s.sort));
    main = fileList(container, files, s.view);
  }
  if (s.files.length < s.total) container.append(sentinel(s));
}

// Lo que obliga a rehacer la lista. El resto (qué suena, qué está marcado, más páginas) se actualiza sobre lo ya pintado.
const STRUCTURE = ['failed', 'section', 'path', 'folders', 'groups', 'results', 'found', 'searchIn', 'sort', 'view', 'filters', 'loading', 'offlineTick'];
const extended = (a, b) => b.length > a.length && (!a.length || (a[0] === b[0] && a.at(-1) === b[a.length - 1]));

/** Aplica los cambios de `prev` a `s` tocando solo las tarjetas afectadas. Devuelve false si hay que pintar la lista de nuevo. */
export function updateExplorer(container, prev, s) {
  if (STRUCTURE.some((k) => prev[k] !== s[k]) || foldersMissing(prev) !== foldersMissing(s)) return false; // el recuento puede llegar después de la lista
  if (prev.files !== s.files) {
    const plain = applyFileFilters(s.files, s) === s.files;
    if (!main || !plain || !extended(prev.files, s.files)) return false;
    const more = s.files.slice(prev.files.length);
    main.files = s.files;
    main.list.append(more);
  }
  if (prev.playingId !== s.playingId) markPlaying(container, prev.playingId, s.playingId);
  if (prev.selected !== s.selected) markSelected(container, prev.selected, s.selected);
  container.classList.toggle('selecting', selecting(s));
  if (prev.files !== s.files || prev.loadingMore !== s.loadingMore) {
    container.querySelector('.load-more')?.remove();
    if (s.results === null && s.files.length < s.total) container.append(sentinel(s));
  }
  return true;
}

let observer = null;
function sentinel(s) {
  const el = h('div', { class: 'load-more' }, s.loadingMore ? 'Cargando…' : `${s.files.length} de ${s.total}`);
  observer?.disconnect();
  observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && loadMore(), { rootMargin: '600px' });
  observer.observe(el);
  return el;
}
