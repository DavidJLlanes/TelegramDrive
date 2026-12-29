/** Recorre lo soltado con arrastrar y soltar: expande carpetas en sus archivos con ruta relativa.
 *  Un archivo o carpeta que no se pueda leer no estropea el resto: se reintenta y, si sigue fallando, se apunta en `failed`. */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RETRY_WAITS = [150, 600]; // fallos pasajeros: disco ocupado, antivirus, unidad de red

// Archivos ocultos que crean Windows y macOS en cada carpeta: no son contenido del usuario
const JUNK = /^(thumbs\.db|desktop\.ini|\.ds_store|\._.*)$/i;
export const isJunk = (name) => JUNK.test(name);

async function withRetry(fn, waits) {
  for (let i = 0; ; i += 1) {
    try { return await fn(); } catch (err) { if (i >= waits.length) throw err; await sleep(waits[i]); }
  }
}

const readAll = (reader) => new Promise((resolve, reject) => {
  const out = [];
  const next = () => reader.readEntries((batch) => {
    if (!batch.length) resolve(out); else { out.push(...batch); next(); }
  }, reject);
  next();
});

async function walk(entry, prefix, out, waits, count) {
  const rel = prefix + entry.name;
  if (entry.isFile && isJunk(entry.name)) return;
  let children = [];
  try {
    if (entry.isFile) out.entries.push({ file: await withRetry(() => new Promise((res, rej) => entry.file(res, rej)), waits), rel });
    else if (entry.isDirectory) children = await withRetry(() => readAll(entry.createReader()), waits);
  } catch (err) { out.failed.push({ rel, folder: Boolean(entry.isDirectory), reason: err?.name || 'Error' }); }
  if (entry.isFile) count.files += 1;
  for (const child of children) await walk(child, `${rel}/`, out, waits, count);
}

/** → { entries: [{ file, rel }], failed: [{ rel, folder, reason }] }. */
export async function walkEntries(roots, waits = RETRY_WAITS, count = { files: 0 }) {
  const out = { entries: [], failed: [] };
  for (const entry of roots) await walk(entry, '', out, waits, count);
  return out;
}

/** Debe llamarse de forma síncrona dentro del evento drop (después la lista se vacía). */
export async function scanDrop(dataTransfer, count) {
  const roots = [...(dataTransfer.items || [])]
    .map((it) => (it.kind === 'file' ? it.webkitGetAsEntry?.() : null)).filter(Boolean);
  if (!roots.length) return { entries: [...dataTransfer.files].map((file) => ({ file, rel: '' })), failed: [] };
  return walkEntries(roots, RETRY_WAITS, count);
}
