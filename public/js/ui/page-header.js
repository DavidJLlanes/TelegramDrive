import { h, fill } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { navigate } from '../core/router.js';
import { playFolder } from '../core/playback.js';
import { watchScreen } from '../core/motion.js';
import { playButtons } from './play-buttons.js';
import { libraryHead } from './library-head.js';
import { emptyTrash } from './trash-view.js';
import { explorerButtons } from './explorer-tools.js';
import { setTopTitle } from './compact-head.js';
import { heroArt } from './hero.js';
import { pageHead } from './page-view.js';

const plural = (n, one, many) => `${n.toLocaleString('es-ES')} ${n === 1 ? one : many}`;

function crumbs(path) {
  const parts = path.split('/').filter(Boolean);
  if (parts.length < 2) return null; // en la raíz y en el primer nivel no hay carpetas madre que mostrar
  const nodes = [];
  parts.slice(0, -1).forEach((part, i) => {
    if (i) nodes.push(h('span', { class: 'crumb-sep', 'aria-hidden': 'true' }, '/'));
    nodes.push(h('button', { class: 'crumb', onclick: () => navigate(`/${parts.slice(0, i + 1).join('/')}`) }, part));
  });
  return h('nav', { class: 'crumbs', 'aria-label': 'Ruta' }, nodes);
}

function subtitle(s) {
  if (s.loading && s.results === null) return '';
  if (s.results !== null) {
    const n = s.results.length + (s.found ? s.found.folders.length + s.found.artists.length + s.found.albums.length : 0);
    const more = s.results.length >= 200; // tope del servidor: se dice, para que no parezca que no hay más
    return `${more ? 'Más de ' : ''}${plural(n, 'resultado', 'resultados')} para “${s.query.trim()}”`;
  }
  const parts = [];
  if (s.folders.length) parts.push(plural(s.folders.length, 'carpeta', 'carpetas'));
  if (s.total) parts.push(plural(s.total, 'archivo', 'archivos'));
  if (s.failed) return '';
  return parts.length ? parts.join(' y ') : s.path === '/' ? '' : 'Sin contenido todavía';
}

function tools(s) {
  const mayHaveMusic = s.results === null && (s.folders.some((f) => f.music !== false) || s.files.some((f) => f.kind === 'audio'));
  return [...(mayHaveMusic ? playButtons((o) => playFolder(s.path, o)) : []), ...explorerButtons(s)];
}

function folderHead(s) {
  return {
    crumbs: s.results !== null ? null : crumbs(s.path),
    title: s.results !== null ? 'Resultados' : s.path === '/' ? 'Inicio' : s.path.split('/').pop(),
    sub: subtitle(s), tools: tools(s),
  };
}

function trashHead(s) {
  const n = s.trash.files.length + s.trash.folders.length;
  return {
    crumbs: null, title: 'Papelera', sub: s.trash.loading || s.trash.failed ? '' : `Se borra definitivamente a los ${s.trash.days} días · ${plural(n, 'elemento', 'elementos')}`,
    tools: n ? [h('button', { class: 'btn btn-danger', type: 'button', onclick: emptyTrash }, icon('trash'), 'Vaciar papelera')] : null,
  };
}

// Lo único de lo que depende la cabecera: con cualquier otro cambio (qué suena, qué está marcado…) no se repinta.
const DEPENDS = ['section', 'path', 'folders', 'files', 'total', 'loading', 'failed', 'results', 'found', 'lib', 'trash', 'page', 'sort', 'view', 'filters', 'offlineTick'];

function headFor(s) {
  if (s.results !== null) return folderHead(s);
  if (s.section === 'library') return libraryHead(s.lib);
  if (s.section === 'trash') return trashHead(s);
  return s.section === 'page' ? pageHead(s) : folderHead(s);
}

export function createPageHeader() {
  const el = h('header', { class: 'page-head' });
  let last = null;
  const paint = (s) => {
    if (last && DEPENDS.every((k) => last[k] === s[k])) return;
    last = s;
    const head = headFor(s);
    const list = head.tools && (head.tools instanceof Node ? [head.tools] : head.tools.filter(Boolean));
    const tools = list?.length ? h('div', { class: 'page-tools' }, list) : null;
    const text = h('div', { class: 'page-title' }, head.crumbs, h('h1', {}, head.title), head.sub ? h('p', {}, head.sub) : null);
    el.className = `page-head${head.hero ? ' hero' : ''}${list?.some((b) => b.matches('.btn-primary, .btn-danger')) ? '' : ' slim'}`;
    setTopTitle(head.title);
    if (head.hero) fill(el, heroArt(el, head.hero), h('div', { class: 'hero-side' }, text, tools));
    else fill(el, text, tools);
  };
  watchScreen(el, paint);
  return el;
}
