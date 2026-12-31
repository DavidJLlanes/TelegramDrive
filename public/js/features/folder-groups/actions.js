// Acciones sobre los separadores: crear, editar, ordenar, quitar y repartir carpetas.
import { http } from '../../core/api.js';
import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { reload } from '../../core/drive.js';
import { appState } from '../../core/store.js';
import { confirmDialog, dialog } from '../../ui/modal.js';
import { toast, toastError } from '../../ui/toast.js';
import { editGroup } from './editor.js';
import { NEW_GROUP, groupLabel } from './styles.js';

async function save(fn, done) {
  try {
    await fn();
    await reload();
    if (done) toast(done, { type: 'ok' });
    return true;
  } catch (err) { toastError(err); return false; }
}

/** ¿Se puede agrupar aquí? Solo en la pantalla de una carpeta que tiene carpetas dentro (no en resultados de búsqueda). */
export const canGroup = (s = appState.get()) => s.section === 'files' && s.results === null && s.folders.length > 0;
const plural = (n) => `${n} ${n === 1 ? 'carpeta' : 'carpetas'}`;

/** `ids`: carpetas ya marcadas. Devuelve true si se creó. */
export async function newGroup(ids = []) {
  const { path, folders, groups } = appState.get();
  const data = await editGroup({ heading: 'Nuevo separador', look: NEW_GROUP, folders, chosen: ids, others: groups, confirmLabel: 'Crear' });
  return data ? save(() => http.post('folder-groups', { path, ...data }), 'Separador creado') : false;
}

async function changeGroup(group) {
  const { folders, groups } = appState.get();
  const data = await editGroup({ heading: 'Editar separador', look: group, folders, chosen: group.folders, others: groups.filter((g) => g.id !== group.id) });
  if (!data) return;
  const { name, line, title, align, color } = data;
  await save(() => http.patch(`folder-groups/${group.id}`, { name, line, title, align, color, folders: data.folders }), 'Separador actualizado');
}

async function removeGroup(group) {
  const ok = await confirmDialog({
    title: 'Quitar separador', confirmLabel: 'Quitar',
    message: `Se quitará «${groupLabel(group)}». ${group.folders.length ? 'Sus carpetas no se borran: vuelven arriba, sin grupo.' : 'No se borra ninguna carpeta.'}`,
  });
  if (ok) await save(() => http.delete(`folder-groups/${group.id}`), 'Separador quitado');
}

const moveGroup = (group, dir) => save(() => http.post(`folder-groups/${group.id}/move`, { dir }));

export function groupMenu(group) {
  const { groups } = appState.get();
  const at = groups.findIndex((g) => g.id === group.id);
  return [
    { label: 'Editar separador…', icon: 'edit', run: () => changeGroup(group) },
    ...(at > 0 ? [{ label: 'Subir', icon: 'arrowUp', run: () => moveGroup(group, -1) }] : []),
    ...(at < groups.length - 1 ? [{ label: 'Bajar', icon: 'arrowDown', run: () => moveGroup(group, 1) }] : []),
    'sep',
    { label: 'Quitar separador', icon: 'trash', danger: true, run: () => removeGroup(group) },
  ];
}

export const assignTo = (ids, group) => save(() => http.post('folder-groups/assign', { path: appState.get().path, folders: ids, group: group?.id ?? null }),
  group ? `${plural(ids.length)} en «${groupLabel(group)}»` : `${plural(ids.length)} sin grupo`);

/** Elige a qué grupo van unas carpetas de esta pantalla. Sin separadores todavía, abre el editor con ellas marcadas. */
export async function chooseGroup(folders) {
  const { groups } = appState.get();
  const ids = folders.map((f) => f.id);
  if (!groups.length) return newGroup(ids);
  const current = groups.find((g) => ids.every((id) => g.folders.includes(id)))?.id ?? (groups.some((g) => ids.some((id) => g.folders.includes(id))) ? undefined : null);
  let picked = current;
  const options = [{ id: null, label: 'Sin grupo', glyph: 'folder' }, ...groups.map((g) => ({ id: g.id, label: groupLabel(g), glyph: 'separator' })), { id: 'new', label: 'Nuevo separador…', glyph: 'plus' }]
    .map((o) => h('button', { type: 'button', class: 'folder-option', role: 'option', 'aria-selected': String(o.id === current), onclick: (e) => {
      picked = o.id;
      options.forEach((b) => b.setAttribute('aria-selected', String(b === e.currentTarget)));
    } }, icon(o.glyph), h('span', {}, o.label)));
  const ok = await dialog({
    title: folders.length === 1 ? `Grupo de «${folders[0].name}»` : `Grupo de ${plural(folders.length)}`, confirmLabel: 'Aceptar',
    content: h('div', { class: 'folder-picker', role: 'listbox', 'aria-label': 'Grupo' }, options),
  });
  if (!ok || picked === current) return false;
  return picked === 'new' ? newGroup(ids) : assignTo(ids, groups.find((g) => g.id === picked) ?? null);
}
