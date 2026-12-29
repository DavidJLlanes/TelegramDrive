// Quita del índice lo que ya no está en Telegram. Es la única operación que hace «desaparecer» cosas de la app, así que nunca se
// fía de la lectura del chat (en diciembre de 2026 el buscador de Telegram cortó en 10.000 mensajes y se quitaron 8.665):
//   1. lo que falta se pregunta a Telegram uno a uno, por su id, y lo que sigue existiendo se conserva;
//   2. si aun así hay muchas bajas, no se toca nada hasta que el usuario lo confirma;
//   3. antes de quitar se guarda una copia del índice en data/index-backups.
import fs from 'node:fs';
import path from 'node:path';
import { toRecord } from './records.js';
import { inChunks } from '../db/database.js';
import { config } from '../config/index.js';

const KEEP_COPIES = 3;
const GUARD_FROM = 20; // con bibliotecas más pequeñas no se pide confirmación

/** Bajas que se aceptan sin preguntar: el 5 % de la biblioteca, entre 5 y 100. */
export const maxSilent = (known) => (known < GUARD_FROM ? Infinity : Math.min(100, Math.max(5, Math.floor(known * 0.05))));

function saveCopy(db, dir = path.join(config.dataDir, 'index-backups')) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, `index-${Date.now()}.db`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  fs.chmodSync(file, 0o600);
  fs.readdirSync(dir).filter((f) => /^index-\d+\.db$/.test(f)).sort().slice(0, -KEEP_COPIES).forEach((f) => fs.rmSync(path.join(dir, f), { force: true }));
  return file;
}

export class IndexPruner {
  constructor({ tg, db, tree, files, playlists }) { Object.assign(this, { tg, db, tree, files, playlists }); }

  #ids() {
    return { files: this.files.allIds(), folders: this.tree.allMsgIds(), playlists: this.playlists.allMsgIds() };
  }

  /** De los ids que no salieron al leer el chat, los que de verdad ya no existen. Los demás se devuelven como registros vivos. */
  async #verify(ids) {
    const alive = [];
    const real = ids.filter((id) => id > 0); // los negativos son carpetas reconstruidas, sin mensaje
    const found = new Set();
    for (const message of await this.tg.existing(real)) {
      found.add(message.id);
      const record = toRecord(message);
      if (record) alive.push(record);
    }
    return { gone: new Set(ids.filter((id) => !found.has(id))), alive };
  }

  /** Quita de `stale` las carpetas que contienen, a cualquier nivel, archivos que siguen vivos. */
  #notInUse(stale, goneFiles) {
    if (!stale.length) return stale;
    const used = new Set();
    for (const { id, folder } of this.db.stmt('SELECT msg_id AS id, folder FROM files').all()) {
      if (goneFiles.has(id)) continue;
      for (let cur = folder; cur && !used.has(cur); cur = this.tree.get(cur)?.parent) used.add(cur);
    }
    const free = stale.filter((id) => !used.has(id));
    if (free.length < stale.length) console.warn(`[sync] ${stale.length - free.length} carpetas ya no están en Telegram pero tienen archivos: se conservan`);
    return free;
  }

  /**
   * `seen`: ids leídos del chat; `maxId`: no se mira nada posterior (subidas hechas durante la lectura).
   * `chatChanged`: los ids son de otro chat, no hay nada que verificar. Devuelve { alive, blocked }.
   */
  async run({ seen, maxId, confirmed = false, chatChanged = false }) {
    const before = this.#ids();
    const known = before.files.length + before.folders.length + before.playlists.length;
    const missing = [...before.files, ...before.folders.map((f) => f.id), ...before.playlists.map((p) => p.msgId)].filter((id) => id <= maxId && !seen.has(id));
    if (!missing.length) return { alive: [], blocked: null };
    const { gone, alive } = chatChanged ? { gone: new Set(missing), alive: [] } : await this.#verify(missing);
    if (alive.length) console.warn(`[sync] la lectura del chat se dejó ${alive.length} elementos que siguen en Telegram: se conservan`);

    // Se vuelve a mirar el índice: pudo cambiar mientras se preguntaba a Telegram
    const now = this.#ids();
    const files = now.files.filter((id) => gone.has(id));
    const folders = this.#notInUse(now.folders.filter((f) => gone.has(f.id)).map((f) => f.folderId), new Set(files));
    const playlists = now.playlists.filter((p) => gone.has(p.msgId));
    const stale = files.length + folders.length + playlists.length;
    if (!stale) return { alive, blocked: null };
    if (!confirmed && !chatChanged && (stale > maxSilent(known) || (!seen.size && known))) {
      console.warn(`[sync] ${stale} de ${known} elementos ya no están en Telegram: no se quitan hasta que se confirme`);
      return { alive, blocked: { stale, known } };
    }
    const copy = saveCopy(this.db); // si no se puede guardar la copia (disco lleno…), falla y no se quita nada
    this.db.tx(() => {
      playlists.forEach((p) => this.playlists.remove(p.id));
      this.files.remove(files);
      inChunks(folders, (c) => c.forEach((id) => this.db.stmt('DELETE FROM folders WHERE id = ?').run(id)));
    });
    this.tree.reload();
    console.log(`[sync] quitados ${files.length} archivos y ${folders.length} carpetas que ya no están en Telegram (copia del índice: ${copy})`);
    return { alive, blocked: null };
  }
}
