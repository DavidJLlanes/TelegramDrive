// Filtros de la lista. Escritorio: chips por tipo y dos menús (fecha y tamaño) sobre la lista. Móvil: un botón en la cabecera
// que abre una hoja, y sobre la lista solo los filtros puestos, para quitarlos con un toque.
import { h, fill } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { appState } from '../../core/store.js';
import { openMenu, openPanel, closeMenu } from '../../ui/menu.js';
import { KINDS, DATES, SIZES, DEFAULT_FILTERS, isActive } from './predicates.js';

const labelOf = (options, value) => options.find(([v]) => v === value)?.[1];
const reset = () => appState.set({ filters: { ...DEFAULT_FILTERS } });

const chips = (options, value, onPick) => options.map(([v, text]) => h('button', {
  class: `fl-chip${v === value ? ' on' : ''}`, type: 'button', 'aria-pressed': String(v === value), onclick: () => onPick(v),
}, text));

const picker = (options, value, onPick) => h('button', {
  class: `fl-chip fl-pick${value === 'any' ? '' : ' on'}`, type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
  onclick: (e) => openMenu(e.currentTarget, options.map(([v, label]) => ({ label, icon: 'filter', checked: v === value, run: () => onPick(v) }))),
}, labelOf(options, value), icon('chevronDown'));

/** Barra sobre la lista (en el móvil solo se ve si hay algún filtro puesto). */
export function filterBar(state, set) {
  const f = state.filters;
  const on = isActive(f);
  const active = [['kind', KINDS, 'all'], ['date', DATES, 'any'], ['size', SIZES, 'any']].filter(([key, , none]) => f[key] !== none)
    .map(([key, options, none]) => h('button', { class: 'fl-chip on', type: 'button', 'aria-label': `Quitar filtro: ${labelOf(options, f[key])}`, onclick: () => set({ [key]: none }) }, labelOf(options, f[key]), icon('close')));
  return h('div', { class: 'fl-wrap' },
    h('div', { class: 'fl-bar', role: 'group', 'aria-label': 'Filtros' }, h('div', { class: 'fl-chips' }, chips(KINDS, f.kind, (kind) => set({ kind }))),
      h('div', { class: 'fl-extra' }, picker(DATES, f.date, (date) => set({ date })), picker(SIZES, f.size, (size) => set({ size })),
        on ? h('button', { class: 'btn btn-ghost fl-clear', type: 'button', onclick: reset }, icon('close'), `Quitar filtros · ${state.visibleCount}`) : null)),
    on ? h('div', { class: 'fl-active' }, active) : null);
}

/** Botón de la cabecera (móvil). */
export function filterTool(state, set) {
  const open = (e) => {
    const body = h('div', { class: 'fl-panel' });
    const paint = () => {
      const f = appState.get().filters;
      const group = (title, options, key) => h('section', {}, h('h3', {}, title), h('div', { class: 'fl-group' }, chips(options, f[key], (v) => { set({ [key]: v }); paint(); })));
      fill(body, group('Tipo', KINDS, 'kind'), group('Fecha', DATES, 'date'), group('Tamaño', SIZES, 'size'),
        h('div', { class: 'fl-foot' }, h('button', { class: 'btn', type: 'button', disabled: !isActive(f), onclick: () => { reset(); paint(); } }, 'Quitar filtros'),
          h('button', { class: 'btn btn-primary', type: 'button', onclick: closeMenu }, 'Ver')));
    };
    paint();
    openPanel(e.currentTarget, 'Filtrar', body);
  };
  return h('button', { class: `btn btn-icon fl-tool${isActive(state.filters) ? ' on' : ''}`, type: 'button', 'aria-label': 'Filtrar', 'aria-haspopup': 'dialog', onclick: open }, icon('filter'));
}
