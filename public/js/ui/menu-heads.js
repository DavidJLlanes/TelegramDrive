// Cabeceras de los menús cuando salen como hoja en el móvil: miniatura, nombre y un dato (en los archivos, su nombre real).
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { displayName } from '../core/tags.js';
import { formatBytes } from '../core/format.js';
import { fileCover } from './covers.js';
import { tint } from '../core/color.js';
import { paintColor } from './folder-styles-data.js';
import { folderImageUrl } from '../core/api.js';

export function fileSheet(file) {
  const title = displayName(file);
  return { title, sub: [title === file.name ? null : file.name, formatBytes(file.size)].filter(Boolean).join(' · '), art: fileCover(file) };
}

export function folderSheet(folder) {
  const art = h('div', { class: 'sheet-folder' }, folder.image ? h('img', { src: folderImageUrl(folder), alt: '' }) : null,
    folder.icon === 'none' ? null : icon(folder.icon || 'folder'));
  const hue = Number.isInteger(folder.color) ? folder.color : folder.inherited;
  if (paintColor(art, hue)) art.classList.add('hued'); else tint(art, folder.name);
  return { title: folder.name, sub: 'Carpeta', art };
}
