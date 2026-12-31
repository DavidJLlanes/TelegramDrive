// Botones de la cabecera de una carpeta o de los resultados: orden, vista, filtros (features/filters) y el menú «⋯» con el resto.
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { appState, prefs } from '../core/store.js';
import { reload } from '../core/drive.js';
import { explorerTools } from '../core/explorer-ext.js';
import { pickFiles } from '../features/uploads/index.js';
import { canGroup, newGroup } from '../features/folder-groups/actions.js';
import { createFolder } from './actions.js';
import { openMenu } from './menu.js';
import { compact } from './search-bar.js';
import { selectAll, startSelecting } from './selection.js';

const SORT_LABELS = { name: 'Nombre', date: 'Fecha', size: 'Tamaño' };

const sortItems = () => Object.entries(SORT_LABELS).map(([sort, label]) => ({
  label: `Ordenar por ${label.toLowerCase()}`, icon: 'sort', checked: appState.get().sort === sort,
  run: () => { prefs.save('sort', sort); appState.set({ sort }); if (appState.get().results === null) reload(); },
}));

function toggleView() {
  const view = appState.get().view === 'grid' ? 'list' : 'grid';
  prefs.save('view', view); appState.set({ view });
}
const viewLabel = (s) => (s.view === 'grid' ? 'Ver como lista' : 'Ver como cuadrícula');
const viewIcon = (s) => (s.view === 'grid' ? 'list' : 'grid');

function moreItems() {
  const s = appState.get();
  const some = s.results === null ? s.folders.length || s.files.length : s.results.length || s.found?.folders.length;
  return [
    // En el móvil, orden y vista van aquí; en escritorio tienen su propio botón
    ...(compact() ? [...sortItems(), 'sep', { label: viewLabel(s), icon: viewIcon(s), run: toggleView }] : []),
    ...(some ? [{ label: 'Seleccionar', icon: 'check', run: startSelecting }, { label: 'Seleccionar todo', icon: 'checklist', run: selectAll }] : []),
    ...(s.results === null ? ['sep', { label: 'Subir archivos', icon: 'upload', run: () => pickFiles() }, { label: 'Nueva carpeta', icon: 'folderPlus', run: createFolder }] : []),
    ...(canGroup(s) ? [{ label: 'Nuevo separador', icon: 'separator', run: () => newGroup() }] : []),
  ];
}

export const explorerButtons = (s) => [
  h('button', { class: 'btn hide-mobile', type: 'button', 'aria-haspopup': 'menu', onclick: (e) => openMenu(e.currentTarget, sortItems()) }, icon('sort'), SORT_LABELS[s.sort]),
  h('button', { class: 'btn btn-icon hide-mobile', type: 'button', 'aria-label': viewLabel(s), title: viewLabel(s), onclick: toggleView }, icon(viewIcon(s))),
  ...explorerTools(s),
  h('button', { class: 'btn btn-icon', type: 'button', 'aria-label': 'Más acciones', 'aria-haspopup': 'menu', onclick: (e) => openMenu(e.currentTarget, moreItems()) }, icon('dots')),
];
