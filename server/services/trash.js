import { encodeFile, encodeFolder } from '../telegram/codec.js';
import { ROOT } from '../db/folder-tree.js';
import { notFound } from '../utils/errors.js';
import { normalizePath, validateName } from '../utils/paths.js';
import { validateFolderChange } from './folder-limits.js';
import { dropCacheFile, dropCacheFolder } from './image-cache/paths.js';
import { toRecord } from './records.js';
import { republishFile } from './republish.js';

export const TRASH_DAYS = 30;
const DAY = 86_400_000;

/** Papelera: enviar = editar UN mensaje (marca "x"); los archivos de una carpeta eliminada quedan ocultos sin tocarlos. */
export class TrashOps {
  constructor({ tg, db, tree, files, playlists, lock, fileOps, folderOps, toDto }) {
    Object.assign(this, { tg, db, tree, files, playlists, lock, fileOps, folderOps, toDto });
  }

  #hide() { this.files.refreshHidden(this.tree.hiddenIds); }

  trashFile(id) {
    return this.lock.run(async () => {
      const row = this.files.get(Number(id));
      if (!row || row.hidden) throw notFound('Archivo no encontrado');
      const ts = Date.now();
      await this.tg.editText(row.id, encodeFile({ folder: row.folder, name: row.name, trashed: ts, ovr: this.files.overrideOf(row.id) }));
      this.files.setTrashed(row.id, ts);
      await dropCacheFile(row.id, this.tree.pathOf(row.folder));
    });
  }

  trashFolder(path) {
    return this.lock.run(async () => {
      const id = this.tree.resolve(normalizePath(path));
      if (id === null || id === ROOT) throw notFound('La carpeta no existe');
      const f = this.tree.get(id);
      const ts = Date.now();
      const msgId = await this.tg.rewriteText(f.msgId, encodeFolder({ id, parent: f.parent, name: f.name, trashed: ts, color: f.color, icon: f.icon }));
      if (msgId !== f.msgId) this.tree.setMsgId(id, msgId);
      this.tree.update(id, { parent: f.parent, name: f.name, trashed: ts });
      this.#hide();
      await dropCacheFolder(this.tree.pathOf(id));
      return id;
    });
  }

  restoreFile(id) {
    return this.lock.run(async () => {
      const row = this.files.get(Number(id));
      if (!row || !row.trashed) throw notFound('El archivo no está en la papelera');
      const folder = this.tree.exists(row.folder) ? row.folder : ROOT;
      const name = this.fileOps.freeName(folder, row.name, row.id);
      const caption = encodeFile({ folder, name, ovr: this.files.overrideOf(row.id) });
      let current = row.id;
      try { await this.tg.editText(row.id, caption); } catch (err) {
        if (!err.editExpired) throw err;
        current = await republishFile({ tg: this.tg, db: this.db, playlists: this.playlists, id: row.id, caption }); // si no, se purgaría sin remedio
      }
      this.files.move(current, folder, name);
      this.files.setTrashed(current, 0);
      this.#hide();
    });
  }

  restoreFolder(folderId) {
    return this.lock.run(async () => {
      const f = this.tree.get(folderId);
      if (!f || !f.trashed) throw notFound('La carpeta no está en la papelera');
      const parent = this.tree.exists(f.parent) ? f.parent : ROOT;
      let name = f.name;
      for (let n = 1; this.tree.child(parent, name); n++) {
        const suffix = ` (${n})`;
        name = validateName(f.name.slice(0, 120 - suffix.length) + suffix);
      }
      validateFolderChange(this.tree, parent, name, f.id);
      const msgId = await this.tg.rewriteText(f.msgId, encodeFolder({ id: f.id, parent, name, color: f.color, icon: f.icon }));
      if (msgId !== f.msgId) this.tree.setMsgId(f.id, msgId);
      this.tree.update(f.id, { parent, name, trashed: 0 });
      this.#hide();
    });
  }

  list() {
    const paths = new Map();
    const folders = this.tree.trashedRoots().map((f) => ({
      id: f.id, type: 'folder', name: f.name, from: this.tree.pathOf(f.parent) || '/', trashed: f.trashed,
      files: this.files.idsInFolders(this.tree.subtree(f.id)).length,
    }));
    const files = this.files.trashedFiles().map((r) => ({ ...this.toDto(r, paths), trashed: r.trashed }));
    return { folders, files, days: TRASH_DAYS };
  }

  /** Solo borra lo que está en la papelera: un id de algo que no se ha enviado a ella se ignora. */
  async destroy({ files = [], folders = [] }) {
    const trashedFiles = files.map(Number).filter((id) => this.files.get(id)?.trashed > 0);
    const trashedFolders = folders.filter((id) => typeof id === 'string' && this.tree.get(id)?.trashed > 0);
    let count = await this.fileOps.destroy(trashedFiles);
    for (const id of trashedFolders) count += (await this.folderOps.destroy(id)).deleted;
    return { deleted: count };
  }

  empty() {
    const { files, folders } = this.list();
    return this.destroy({ files: files.map((f) => f.id), folders: folders.map((f) => f.id) });
  }

  /** Borra definitivamente lo que lleva más de 30 días en la papelera. */
  async purge(now = Date.now()) {
    const limit = now - TRASH_DAYS * DAY;
    const { files, folders } = this.list();
    const oldFiles = files.filter((f) => f.trashed < limit).map((f) => f.id);
    const oldFolders = folders.filter((f) => f.trashed < limit).map((f) => ({ id: f.id, msgId: this.tree.get(f.id).msgId }));
    if (!oldFiles.length && !oldFolders.length) return { deleted: 0 };
    // Es un borrado definitivo y sin nadie delante: el índice puede estar equivocado, así que se confirma con Telegram que cada
    // elemento sigue marcado como eliminado. Lo que no cuadre se queda como está.
    const trashed = new Set((await this.tg.existing([...oldFiles, ...oldFolders.map((f) => f.msgId)].filter((id) => id > 0)))
      .filter((m) => { const at = toRecord(m)?.trashed; return at > 0 && at < limit; }).map((m) => m.id));
    return this.destroy({ files: oldFiles.filter((id) => trashed.has(id)), folders: oldFolders.filter((f) => trashed.has(f.msgId)).map((f) => f.id) });
  }
}
