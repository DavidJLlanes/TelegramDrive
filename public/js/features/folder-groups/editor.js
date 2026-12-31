// Editor de un separador: vista previa y nombre siempre a la vista, y dos pestañas (qué carpetas agrupa y su aspecto).
import { h, fill } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { dialog } from '../../ui/modal.js';
import { toast } from '../../ui/toast.js';
import { colorPicker } from '../../ui/folder-color.js';
import { ALIGNS, LINES, TITLES, groupLabel } from './styles.js';
import { separator } from './separator.js';

/** Rejilla de opciones de elección única; `sample(valor)` pinta la muestra. */
function choices(label, list, initial, cls, sample, onPick) {
  const box = h('div', { class: cls, role: 'radiogroup', 'aria-label': label });
  const mark = (value) => box.querySelectorAll('[role=radio]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.value === value)));
  box.append(...list.map(([value, name]) => h('button', {
    type: 'button', role: 'radio', class: sample ? 'fsep-choice' : null, 'aria-label': name, dataset: { value }, onclick: () => { mark(value); onPick(value); },
  }, sample?.(value), sample ? h('small', {}, name) : name)));
  mark(initial);
  return box;
}

/** Lista de carpetas con casilla. `taken`: Map id → nombre del grupo en el que ya están. */
function folderChecks(folders, chosen, taken) {
  if (!folders.length) return h('p', {}, 'Aquí no hay carpetas todavía.');
  return h('div', { class: 'folder-picker fsep-folders', role: 'group', 'aria-label': 'Carpetas del grupo' }, folders.map((f) => h('button', {
    type: 'button', class: 'folder-option', role: 'checkbox', 'aria-checked': String(chosen.has(f.id)),
    onclick: (e) => {
      if (!chosen.delete(f.id)) chosen.add(f.id);
      e.currentTarget.setAttribute('aria-checked', String(chosen.has(f.id)));
    },
  }, h('span', { class: 'fsep-box' }, icon('check')), h('span', { class: 'fsep-folder' }, f.name), taken.has(f.id) ? h('small', {}, taken.get(f.id)) : null)));
}

/**
 * look: aspecto inicial · folders: carpetas de la pantalla · chosen: ids marcados · others: los demás grupos.
 * Devuelve { name, line, title, align, color, folders } o null si se cancela.
 */
export function editGroup({ heading, look: initial, folders, chosen: marked = [], others = [], confirmLabel = 'Guardar' }) {
  const look = { ...initial };
  const chosen = new Set(marked);
  const taken = new Map(others.flatMap((g) => g.folders.map((id) => [id, groupLabel(g)])));
  const preview = h('div', { class: 'fsep-preview', 'aria-hidden': 'true' });
  const paint = () => fill(preview, look.name || look.line !== 'none' ? separator(look, { tag: 'span' }) : h('small', {}, 'Escribe un nombre o elige una línea'));
  const set = (key) => (value) => { look[key] = value; paint(); };

  const name = h('input', { class: 'input', type: 'text', value: look.name, placeholder: 'Nombre (opcional)', 'aria-label': 'Nombre del separador', maxlength: 60, autocomplete: 'off',
    oninput: (e) => { look.name = e.target.value.trim(); paint(); } });
  const colors = colorPicker(look.color);
  colors.el.addEventListener('click', () => { if (colors.get() !== look.color) set('color')(colors.get()); });
  const label = (text) => h('div', { class: 'picker-label' }, text);
  const panes = {
    folders: h('div', { class: 'fsep-pane' }, folderChecks(folders, chosen, taken)),
    look: h('div', { class: 'fsep-pane' },
      label('Separador'), choices('Separador', LINES, look.line, 'fsep-choices', (line) => separator({ name: '', line, title: 'plain', align: 'left', color: -1 }), set('line')),
      label('Estilo del nombre'), choices('Estilo del nombre', TITLES, look.title, 'fsep-choices', (title) => separator({ name: 'Techno', line: 'none', title, align: 'center', color: -1 }, { tag: 'span' }), set('title')),
      label('Posición del nombre'), choices('Posición del nombre', ALIGNS, look.align, 'tone-tabs', null, set('align')),
      label('Color'), colors.el),
  };
  const tabs = h('div', { class: 'tone-tabs', role: 'tablist' });
  const show = (id) => {
    tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === id)));
    for (const [key, pane] of Object.entries(panes)) pane.hidden = key !== id;
  };
  tabs.append(...[['look', 'Diseño'], ['folders', 'Carpetas']].map(([id, text]) => h('button', { type: 'button', role: 'tab', dataset: { tab: id }, onclick: () => show(id) }, text)));
  show('look'); paint();
  return dialog({
    title: heading, confirmLabel, content: h('div', { class: 'fsep-editor' }, preview, name, tabs, panes.look, panes.folders),
    onConfirm: () => {
      if (look.name || look.line !== 'none') return { ...look, folders: [...chosen] };
      toast('Ponle un nombre o elige una línea', { type: 'error' });
      return undefined;
    },
  });
}
