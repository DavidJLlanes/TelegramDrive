import { h } from '../core/dom.js';
import { appState } from '../core/store.js';
import { setSearchScope } from '../core/drive.js';
import { SEARCH_SCOPES } from '../core/search-scopes.js';

/** Fila «Buscar en»: todo, archivos, carpetas, álbumes o artistas. `onPick`: aviso tras elegir (opcional). */
export function searchScope(onPick) {
  const { searchIn } = appState.get();
  const row = h('div', { class: 'search-in', role: 'group', 'aria-label': 'Buscar en' }, h('span', {}, 'Buscar en'),
    SEARCH_SCOPES.map(([id, label]) => h('button', {
      class: `fl-chip${id === searchIn ? ' on' : ''}`, type: 'button', 'aria-pressed': String(id === searchIn),
      onclick: () => { setSearchScope(id); onPick?.(); },
    }, label)));
  requestAnimationFrame(() => { // en pantallas estrechas la fila se desliza: que se vea el elegido
    const on = row.querySelector('.on');
    if (on && row.scrollWidth > row.clientWidth) row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  });
  return row;
}
