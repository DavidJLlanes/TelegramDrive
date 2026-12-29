// Último recurso: carpetas que el índice necesita (contienen archivos o subcarpetas) pero que ya no están en Telegram.
// El nombre y el sitio se deducen de la caché de miniaturas, que se guarda en carpetas con su ruta real
// (data/thumbs/Música/Disco/123.webp). Si no hay miniaturas, se nombran por el álbum y van a «Carpetas recuperadas».
// Solo se toca el índice: msg_id negativo = aún sin mensaje en Telegram (se publica al renombrarla, moverla o darle estilo).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../db/folder-tree.js';
import { newFolderId } from '../telegram/codec.js';
import { cacheRoots } from './image-cache/paths.js';

const SHELF = 'rescued';
const SHELF_NAME = 'Carpetas recuperadas';

/** Id de archivo → ruta de su carpeta según la caché (la más profunda si hay varias). */
export function cachedPaths(roots = Object.values(cacheRoots)) {
  const out = new Map();
  const walk = (dir, segs) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.isDirectory()) { walk(path.join(dir, e.name), [...segs, e.name]); continue; }
      const id = Number(/^(\d+)\.(webp|jpg)$/.exec(e.name)?.[1]);
      if (id && segs.length > (out.get(id)?.length ?? 0)) out.set(id, segs);
    }
  };
  roots.forEach((r) => walk(r, []));
  return out;
}

/** Ids de carpeta usados por archivos o subcarpetas que no existen en el índice. */
export function missingFolders(db) {
  return db.stmt(`SELECT DISTINCT ref AS id FROM (SELECT folder AS ref FROM files UNION SELECT parent AS ref FROM folders)
    WHERE ref != ? AND ref NOT IN (SELECT id FROM folders)`).all(ROOT).map((r) => r.id);
}

const mostVoted = (votes) => [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

/** Ruta más probable de cada carpeta perdida: se sube desde cada archivo comprobando los nombres que sí se conocen. */
function guessPaths(db, tree, missing, cache) {
  const votes = new Map(missing.map((id) => [id, new Map()]));
  for (const { id, folder } of db.stmt('SELECT msg_id AS id, folder FROM files').all()) {
    const segs = cache.get(id);
    if (!segs) continue;
    let cur = folder; let depth = segs.length;
    while (depth > 0 && tree.get(cur)?.name === segs[depth - 1]) { cur = tree.get(cur).parent; depth -= 1; }
    if (!depth || !votes.has(cur)) continue;
    const key = JSON.stringify(segs.slice(0, depth));
    votes.get(cur).set(key, (votes.get(cur).get(key) ?? 0) + 1);
  }
  return new Map([...votes].map(([id, v]) => [id, JSON.parse(mostVoted(v) ?? 'null')]));
}

/** Reconstruye en el índice las carpetas perdidas. Devuelve { byPath, byAlbum }. */
export function rescueFolders({ db, tree, cache = cachedPaths() }) {
  const missing = missingFolders(db);
  const out = { byPath: 0, byAlbum: 0 };
  if (!missing.length) return out;
  const paths = guessPaths(db, tree, missing, cache);
  let msgId = Math.min(0, db.stmt('SELECT MIN(msg_id) AS m FROM folders').get().m ?? 0);
  const add = (id, parent, wanted) => {
    let name = wanted;
    for (let n = 2; tree.child(parent, name); n += 1) name = `${wanted} (${n})`;
    msgId -= 1;
    tree.insert({ id, msgId, parent, name });
    return id;
  };
  const ensure = (segs) => segs.reduce((parent, name) => tree.child(parent, name)?.id ?? add(newFolderId(), parent, name), ROOT);

  db.tx(() => {
    const located = missing.filter((id) => paths.get(id)).sort((a, b) => paths.get(a).length - paths.get(b).length);
    for (const id of located) { const segs = paths.get(id); add(id, ensure(segs.slice(0, -1)), segs.at(-1)); out.byPath += 1; }
    const lost = missing.filter((id) => !paths.get(id) && id !== SHELF);
    if (lost.length || missing.includes(SHELF)) if (!tree.get(SHELF)) add(SHELF, ROOT, SHELF_NAME);
    for (const id of lost) {
      const album = db.stmt("SELECT album FROM files WHERE folder = ? AND album != '' GROUP BY album ORDER BY COUNT(*) DESC LIMIT 1").get(id)?.album;
      add(id, SHELF, (album ?? 'Carpeta sin nombre').replace(/[/\\]/g, '-').slice(0, 100)); out.byAlbum += 1;
    }
  });
  return out;
}
