import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { openAppMenu, menuLines } from './app-menu.js';
import { topLead, topTitle } from './compact-head.js';
import { pop } from './pop.js';
import { toggleFind } from './search-bar.js';

export function renderTopbar({ onLogout }) {
  return h('header', { class: 'topbar' },
    topLead(), topTitle(),
    // Música en el móvil: la lupa muestra el campo que filtra la lista
    h('button', { class: 'top-find', type: 'button', 'aria-label': 'Filtrar esta lista', onclick: toggleFind }, icon('search')),
    h('button', {
      class: 'menu-toggle pop-fx', type: 'button', 'aria-label': 'Menú', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
      onclick: (e) => { const b = e.currentTarget; pop(b); openAppMenu(b, onLogout); },
    }, menuLines()));
}
