// Lista de canciones (álbum, lista de reproducción, sin conexión): número, título, artista, duración y menú.
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { pressable } from '../core/press.js';
import { trackTitle } from '../core/tags.js';
import { fileSheet } from './menu-heads.js';
import { formatTime, formatBytes } from '../core/format.js';
import { isSaved } from '../core/offline.js';
import { playList } from '../players/audio-player.js';
import { appState } from '../core/store.js';
import { chunkedList } from './chunked-list.js';
import { fileMenu } from './actions.js';
import { openMenu } from './menu.js';
import { moreButton } from './more-button.js';

const eq = () => h('span', { class: 'eq', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));

/** `extraMenu(file, index)`: elementos de menú adicionales (p. ej. "Quitar de la lista"). */
function row(file, list, { extraMenu, albumArtist }) {
  const t = file.tags ?? {};
  const open = () => playList(list, { startId: file.id });
  const items = () => [...(extraMenu ? [...extraMenu(file), 'sep'] : []), ...fileMenu(file, list)];
  return h('div', {
    class: `track${file.id === appState.get().playingId ? ' playing' : ''}`, role: 'listitem', dataset: { id: file.id }, onclick: open,
    oncontextmenu: (e) => { e.preventDefault(); openMenu(e.currentTarget, items(), fileSheet(file)); },
  },
  h('span', { class: 'track-no' }, eq(), h('span', { class: 'track-num' }, t.track || '')),
  h('span', { class: 'track-main' },
    h('span', { class: 'track-title', ...pressable(open) }, trackTitle(file), isSaved(file.id) ? h('span', { class: 'track-saved', title: 'Disponible sin conexión' }, icon('cloud')) : null),
    t.artist && t.artist !== albumArtist ? h('span', { class: 'track-artist' }, t.artist) : null,
    file.insight?.label ? h('span', { class: 'track-bpm' }, file.insight.label) : null), // BPM y tono (listas inteligentes)
  h('span', { class: 'track-meta' }, t.duration ? formatTime(t.duration) : formatBytes(file.size)),
  moreButton(items, () => fileSheet(file)));
}

/** Pinta la lista en `container`. `albumArtist`: artista que ya sale en la cabecera; no se repite en cada fila. */
export function trackList(container, tracks, { extraMenu, albumArtist } = {}) {
  const make = (file) => row(file, tracks, { extraMenu, albumArtist });
  const add = (items) => {
    const list = chunkedList({ className: 'track-list', view: 'track', make });
    container.append(list.el);
    list.append(items);
  };
  const discs = [...new Set(tracks.map((t) => t.tags?.disc ?? 0))];
  if (discs.length < 2) { add(tracks); return; }
  let from = 0;
  while (from < tracks.length) { // un bloque con su título por cada disco seguido
    const disc = tracks[from].tags?.disc ?? 0;
    let to = from + 1;
    while (to < tracks.length && (tracks[to].tags?.disc ?? 0) === disc) to += 1;
    container.append(h('h2', { class: 'section-title' }, disc ? `Disco ${disc}` : 'Otras'));
    add(tracks.slice(from, to));
    from = to;
  }
}
