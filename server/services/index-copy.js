// Copias locales del índice (data/index-backups): una al día y otra antes de cada limpieza. Guardan también lo que no está en
// Telegram (letras, escuchas, listas inteligentes, álbumes de fotos). Protegen de un fallo de la app, no de perder el servidor:
// para eso están las copias cifradas (features/backup).
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config/index.js';
import { roomFor } from '../utils/disk.js';

const KEEP = { diaria: 3, limpieza: 3 };
const DAY = 86_400_000;
const folder = () => path.join(config.dataDir, 'index-backups');
const NAME = /^index-(diaria|limpieza)-(\d+)\.db$/;
const list = (kind) => { try { return fs.readdirSync(folder()).filter((f) => NAME.exec(f)?.[1] === kind).sort(); } catch { return []; } };

export function saveIndexCopy(db, kind) {
  if (!roomFor(2 * fs.statSync(config.dbFile).size)) throw new Error('no hay espacio en disco para la copia del índice');
  fs.mkdirSync(folder(), { recursive: true, mode: 0o700 });
  const file = path.join(folder(), `index-${kind}-${Date.now()}.db`);
  try { db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`); } catch (err) { fs.rmSync(file, { force: true }); throw err; }
  fs.chmodSync(file, 0o600);
  list(kind).slice(0, -KEEP[kind]).forEach((f) => fs.rmSync(path.join(folder(), f), { force: true }));
  return file;
}

/** Copia diaria (si la última tiene más de un día). Devuelve una función para pararla. */
export function scheduleIndexCopies(db) {
  const tick = () => {
    if (Date.now() - Number(NAME.exec(list('diaria').at(-1) ?? '')?.[2] ?? 0) < DAY) return;
    try { console.log(`[índice] copia diaria: ${saveIndexCopy(db, 'diaria')}`); } catch (err) { console.error('[índice] no se pudo hacer la copia diaria:', err.message); }
  };
  const first = setTimeout(tick, 5 * 60_000); const timer = setInterval(tick, 3_600_000);
  first.unref(); timer.unref();
  return () => { clearTimeout(first); clearInterval(timer); };
}
