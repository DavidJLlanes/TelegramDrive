// Nombres que admite el servidor (utils/paths.js). Se aplican antes de comprobar repetidos y de subir, para que ambos vean lo mismo.
const MAX = 120;
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u00ad\u200b\u200e\u200f\u2028\u2029\u202a-\u202e\u2060-\u206f\ufeff]/g;

/** Huella corta y estable del nombre completo: dos nombres largos que empiezan igual no se confunden. */
function mark(text) {
  let n = 5381;
  for (const c of text) n = (Math.imul(n, 33) ^ c.codePointAt(0)) >>> 0;
  return n.toString(36).padStart(5, '0').slice(-5);
}

const clean = (name) => name.normalize('NFC').replace(INVISIBLE, '').trim() || '_';
const cut = (text, n) => { const s = text.slice(0, n); return /[\ud800-\udbff]$/.test(s) ? s.slice(0, -1) : s; }; // no parte un emoji

export function fitName(name) {
  const full = clean(name);
  if (full.length <= MAX) return full;
  const ext = /\.[^.\s]{1,10}$/.exec(full)?.[0] ?? '';
  const tail = `~${mark(full)}${ext}`;
  return `${cut(full.slice(0, full.length - ext.length), MAX - tail.length).trimEnd()}${tail}`;
}

/** 'Carpeta/Sub/archivo.mp3' con cada parte dentro de los límites. */
export const fitRel = (rel) => (rel ? rel.split('/').map(fitName).join('/') : '');
