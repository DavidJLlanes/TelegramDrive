// Tarjetas del explorador: carpeta (con su color, icono e imagen propios) y archivo.
import { paintColor } from './folder-styles-data.js';
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { tint } from '../core/color.js';
import { displayMeta, displayName } from '../core/tags.js';
import { formatBytes, formatDate } from '../core/format.js';
import { navigate } from '../core/router.js';
import { appState } from '../core/store.js';
import { enhanceCard } from '../core/explorer-ext.js';
import { playFolder } from '../core/playback.js';
import { openFile } from '../players/viewer.js';
import { imageFor } from './folder-card-image.js';
import { shapeCard } from './folder-card-shape.js';
import { openMenu } from './menu.js';
import { fileSheet, folderSheet } from './menu-heads.js';
import { moreButton } from './more-button.js';
import { fileKey, folderKey, isSelected, selecting, toggleSelected } from './selection.js';
import { fileMenu, folderMenu } from './actions.js';
import { fileCover } from './covers.js';
import { kindLabel } from './list-head.js';

const checkbox = (key) => h('button', {
  class: 'check', type: 'button', role: 'checkbox', 'aria-checked': String(isSelected(key)), 'aria-label': 'Seleccionar',
  onclick: (e) => { e.stopPropagation(); toggleSelected(key); },
}, icon('check'));

/** Mientras se selecciona, pulsar un elemento lo marca/desmarca en vez de abrirlo. */
const clickOr = (key, open) => () => (selecting() ? toggleSelected(key) : open());

export function folderCard(folder) {
  const key = folderKey(folder);
  const open = clickOr(key, () => navigate(folder.path));
  const card = h('div', {
    class: `sleeve${isSelected(key) ? ' selected' : ''}`, tabindex: 0, role: 'link', 'aria-label': `Carpeta ${folder.name}`, onclick: open,
    dataset: { path: folder.path },
    onkeydown: (e) => e.key === 'Enter' && open(),
    oncontextmenu: (e) => { e.preventDefault(); openMenu(e.currentTarget, folderMenu(folder), folderSheet(folder)); },
  }, h('span', { class: 'sleeve-name', title: folder.name }, folder.name), folder.icon === 'none' ? null : icon(folder.icon || 'folder'),
    checkbox(key),
    folder.music === false ? null : h('button', {
      class: 'sleeve-play', 'aria-label': `Reproducir ${folder.name}`, title: 'Reproducir la música de esta carpeta',
      onclick: (e) => { e.stopPropagation(); playFolder(folder.path); },
    }, icon('play')),
    moreButton(() => folderMenu(folder), () => folderSheet(folder)));
  const hue = Number.isInteger(folder.color) ? folder.color : folder.inherited; // propio, o heredado de la carpeta madre
  if (paintColor(card, hue)) card.classList.add('hued'); else tint(card, folder.name); // tono + tonalidad (--h, --k)
  shapeCard(card, folder.image ? imageFor(card, folder) : null);
  return enhanceCard(card, folder, 'folder');
}

/** `list()` devuelve los archivos de la lista en ese momento (puede haber crecido con el scroll desde que se pintó la tarjeta). */
export function fileCard(file, list) {
  const key = fileKey(file);
  const open = clickOr(key, () => openFile(file, list()));
  const name = displayName(file);
  return enhanceCard(h('div', {
    class: `tile kind-${file.kind}${file.id === appState.get().playingId ? ' playing' : ''}${isSelected(key) ? ' selected' : ''}`, tabindex: 0, role: 'button', 'aria-label': name,
    dataset: { id: file.id }, onclick: open, onkeydown: (e) => e.key === 'Enter' && open(),
    oncontextmenu: (e) => { e.preventDefault(); openMenu(e.currentTarget, fileMenu(file, list()), fileSheet(file)); },
  },
  fileCover(file), checkbox(key),
  h('div', { class: 'tile-body' }, h('div', { class: 'tile-name', title: file.name }, name),
    h('div', { class: 'tile-meta' }, displayMeta(file).map((text) => h('span', {}, text)))),
  h('span', { class: 'tile-col', title: kindLabel(file) }, kindLabel(file)),
  h('span', { class: 'tile-col num' }, formatBytes(file.size)),
  h('span', { class: 'tile-col num' }, formatDate(file.date)),
  moreButton(() => fileMenu(file, list()), () => fileSheet(file))), file, 'file');
}
