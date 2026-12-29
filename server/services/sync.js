import { toRecord } from './records.js';
import { isUniqueViolation } from '../db/database.js';
import { suffixed } from '../utils/paths.js';
import { IndexPruner } from './index-pruner.js';
import { missingFolders, rescueFolders } from './folder-rescue.js';

const BATCH = 500;

/**
 * Sincroniza el índice SQLite con Telegram.
 *  - incremental: solo mensajes nuevos desde el último id conocido (arranque normal).
 *  - completa: relee todo y poda lo que ya no existe (botón "Sincronizar").
 */
export class Syncer {
  constructor({ tg, db, tree, files, playlists }) {
    Object.assign(this, { tg, db, tree, files, playlists });
    this.pruner = new IndexPruner({ tg, db, tree, files, playlists });
    this.state = { running: false, scanned: 0, full: false, error: null };
    this.promise = null;
  }

  start({ full = false, confirmPrune = false } = {}) {
    this.promise ??= this.#run(full, confirmPrune)
      .catch((err) => { this.state.error = err.message; console.error('[sync] error:', err.message); })
      .finally(() => { this.state.running = false; this.promise = null; this.tg.touched = null; });
    return this.promise;
  }

  async #run(forceFull, confirmPrune) {
    // Si cambia TG_CHAT, los ids de mensaje del chat anterior no sirven: sincronización completa y limpieza del índice.
    const chat = String(this.tg.chat ?? 'me');
    const chatChanged = (this.db.meta.get('chat') ?? 'me') !== chat;
    const last = chatChanged ? 0 : Number(this.db.meta.get('last_msg_id') || 0);
    const full = forceFull || chatChanged || !last;
    this.state = { running: true, scanned: 0, full, error: null, pruneBlocked: null };

    // Leer un chat grande lleva minutos: lo que la app cambie mientras tanto es más nuevo que lo leído y no se pisa.
    this.tg.touched = new Set();
    this.newest = new Set(); // carpetas y listas ya aplicadas: se lee de lo nuevo a lo antiguo, así que la primera versión manda
    const seen = new Set();
    let maxId = last;
    let batch = [];
    const flush = () => {
      if (!batch.length) return;
      const records = batch;
      batch = [];
      this.db.tx(() => records.forEach((r) => this.#apply(r)));
      if (records.some((r) => r.type === 'folder')) this.tree.reload();
      if (this.tree.hiddenIds.size || records.some((r) => r.trashed)) this.files.refreshHidden(this.tree.hiddenIds);
    };

    for await (const message of this.tg.iterAll({ minId: full ? 0 : last })) {
      this.state.scanned += 1;
      maxId = Math.max(maxId, message.id);
      const record = toRecord(message);
      if (!record) continue;
      seen.add(record.msgId);
      batch.push(record);
      if (batch.length >= BATCH) flush();
    }
    flush();

    if (full) {
      const { alive, blocked } = await this.pruner.run({ seen, maxId: chatChanged ? Infinity : maxId, confirmed: confirmPrune, chatChanged });
      batch = alive; flush();
      this.state.pruneBlocked = blocked;
      this.files.refreshHidden(this.tree.hiddenIds);
      this.#rescue();
    }
    this.db.meta.set('last_msg_id', maxId);
    this.db.meta.set('chat', chat);
    if (chatChanged) console.log(`[sync] el chat de almacenamiento cambió a ${chat}: índice reconstruido`);
    console.log(`[sync] ${full ? 'completa' : 'incremental'}: ${this.state.scanned} mensajes revisados, ${this.tree.byId.size} carpetas`);
    if (!full && missingFolders(this.db).length) {
      console.warn('[sync] hay archivos cuyas carpetas no están en el índice: se relee todo el historial');
      await this.#run(true, false);
    }
  }

  /** Tras leer todo el historial, reconstruye las carpetas que se necesitan y no han aparecido. */
  #rescue() {
    const lost = missingFolders(this.db).length;
    if (!lost) return;
    const { byPath, byAlbum } = rescueFolders({ db: this.db, tree: this.tree });
    this.files.refreshHidden(this.tree.hiddenIds);
    console.warn(`[sync] ${lost} carpetas no están en Telegram: ${byPath} reconstruidas por su ruta y ${byAlbum} por su álbum`);
  }

  #apply(r) {
    if (this.tg.touched?.has(r.msgId)) return;
    if (r.type !== 'file') { // puede quedar un mensaje antiguo de la misma carpeta (si no se pudo borrar al republicarla)
      const key = `${r.type}:${r.id}`;
      if (this.newest.has(key)) return;
      this.newest.add(key);
    }
    if (r.type === 'folder') { this.tree.upsertFromSync(r); return; }
    if (r.type === 'playlist') { this.playlists.upsert(r); return; }
    try {
      this.files.upsert(r);
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      this.files.upsert({ ...r, name: suffixed(r.name, r.msgId) }); // duplicado de nombre en la misma carpeta
    }
  }
}
