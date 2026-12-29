// SQLite como caché del índice. Telegram sigue siendo la fuente de verdad: si se pierde, se reconstruye.
// Usa el SQLite integrado de Node (>= 22.5); si no existe, cae a better-sqlite3 (dependencia opcional).
import { createRequire } from 'node:module';
import { SCHEMA_VERSION, migrate } from './schema.js';

const require = createRequire(import.meta.url);

function driver() {
  if (process.env.SQLITE_DRIVER !== 'better-sqlite3') {
    try {
      const { DatabaseSync } = require('node:sqlite');
      return { name: 'node:sqlite', open: (file) => new DatabaseSync(file) };
    } catch { /* Node < 22.5 */ }
  }
  try {
    const Better = require('better-sqlite3');
    return { name: 'better-sqlite3', open: (file) => new Better(file) };
  } catch {
    throw new Error('Se necesita Node >= 22.5 (SQLite integrado) o "npm install better-sqlite3".');
  }
}

export function openDatabase(file) {
  const d = driver();
  const db = d.open(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;');
  const version = db.prepare('PRAGMA user_version').get().user_version;
  if (version > SCHEMA_VERSION) {
    db.close();
    throw new Error(`La base de datos (${file}) es de una versión más nueva de la aplicación. Bórrala para reconstruirla desde Telegram o actualiza el código.`);
  }
  if (version < SCHEMA_VERSION) {
    migrate(db);
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  }

  // Recorrer el árbol de carpetas por `parent`: sin este índice, la biblioteca lee la tabla entera por cada carpeta (el otro es parcial)
  db.exec('CREATE INDEX IF NOT EXISTS folders_parent ON folders (parent)');
  db.exec('CREATE INDEX IF NOT EXISTS files_hidden ON files (trashed, folder) WHERE hidden = 1');

  const cache = new Map();
  const stmt = (sql) => {
    let s = cache.get(sql);
    if (!s) { s = db.prepare(sql); cache.set(sql, s); }
    return s;
  };
  const tx = (fn) => {
    db.exec('BEGIN');
    try { const out = fn(); db.exec('COMMIT'); return out; } catch (err) { db.exec('ROLLBACK'); throw err; }
  };
  const meta = {
    get: (key) => stmt('SELECT value FROM meta WHERE key = ?').get(key)?.value ?? null,
    set: (key, value) => stmt('INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value)),
  };
  /** Contador de escrituras de esta conexión: sirve para saber si algo calculado sigue siendo válido. */
  const changes = () => stmt('SELECT total_changes() AS n').get().n;
  return { stmt, tx, meta, changes, exec: (sql) => db.exec(sql), close: () => db.close(), driver: d.name };
}

export const isUniqueViolation = (err) => /UNIQUE constraint failed/i.test(err?.message ?? '');

/** Ejecuta `fn(chunk)` sobre trozos de ≤500 elementos (límite de parámetros de SQLite). */
export function inChunks(items, fn, size = 500) {
  for (let i = 0; i < items.length; i += size) fn(items.slice(i, i + size));
}
