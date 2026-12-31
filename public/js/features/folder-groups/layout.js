// Pantalla de carpetas con separadores: primero las que no tienen grupo y después cada separador con las suyas (igual en lista y en cuadrícula).
import { h } from '../../core/dom.js';
import { appState } from '../../core/store.js';
import { openMenu } from '../../ui/menu.js';
import { moreButton } from '../../ui/more-button.js';
import { dropFolders } from '../dragmove/index.js';
import { assignTo, groupMenu } from './actions.js';
import { separator } from './separator.js';
import { groupLabel, splitFolders } from './styles.js';

function header(group) {
  const items = () => groupMenu(group);
  const head = () => ({ title: groupLabel(group), sub: 'Separador' });
  const more = moreButton(items, head);
  more.setAttribute('aria-label', `Opciones de «${groupLabel(group)}»`);
  const el = separator(group, { extra: more });
  el.addEventListener('contextmenu', (e) => { e.preventDefault(); openMenu(el, items(), head()); });
  // Soltar carpetas de esta pantalla encima del separador las mete en su grupo
  const idsFor = (paths) => appState.get().folders.filter((f) => paths.includes(f.path)).map((f) => f.id);
  dropFolders(el, (paths) => idsFor(paths).length === paths.length, (paths) => { appState.set({ selected: [], selectMode: false }); assignTo(idsFor(paths), group); });
  return el;
}

/** Nodos para el explorador. `grid(folders)` pinta una tanda de carpetas en la vista actual. */
export function folderSections(s, grid) {
  const { loose, groups } = splitFolders(s.folders, s.groups);
  return [
    loose.length ? grid(loose) : null,
    ...groups.map(({ group, folders }) => h('section', { class: 'fgroup', 'aria-label': groupLabel(group) }, header(group),
      folders.length ? grid(folders) : h('p', { class: 'fgroup-empty' }, 'Sin carpetas. Elígelas desde «⋮» → Editar separador, o arrástralas hasta la línea.'))),
  ].filter(Boolean);
}
