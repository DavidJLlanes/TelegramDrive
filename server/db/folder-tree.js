import { isUniqueViolation } from './database.js';
import { compareNames, searchKey } from '../utils/text.js';

export const ROOT = 'root';

/** Árbol de carpetas en memoria (pocas filas) respaldado por SQLite. Las rutas se derivan de los ids. */
export class FolderTree {
  constructor(db) {
    this.db = db;
    this.reload();
  }

  /** `byId` contiene todas las carpetas (también las de la papelera); `kids` y las búsquedas solo las visibles. */
  reload() {
    const rows = this.db.stmt('SELECT id, msg_id AS msgId, parent, name, trashed, color, icon FROM folders').all();
    this.byId = new Map(rows.map((r) => [r.id, r]));
    const all = new Map();
    for (const f of this.byId.values()) {
      if (!all.has(f.parent)) all.set(f.parent, []);
      all.get(f.parent).push(f);
    }
    this.allKids = all;
    this.hiddenIds = new Set();
    const pending = rows.filter((f) => f.trashed);
    while (pending.length) {
      const f = pending.pop();
      if (this.hiddenIds.has(f.id)) continue;
      this.hiddenIds.add(f.id);
      pending.push(...(all.get(f.id) ?? []));
    }
    this.kids = new Map();
    for (const f of this.byId.values()) {
      if (this.hiddenIds.has(f.id)) continue;
      if (!this.kids.has(f.parent)) this.kids.set(f.parent, new Map());
      this.kids.get(f.parent).set(f.name.toLowerCase(), f);
    }
  }

  exists = (id) => id === ROOT || (this.byId.has(id) && !this.hiddenIds.has(id));
  child = (parent, name) => this.kids.get(parent)?.get(name.toLowerCase()) ?? null;
  get(id) { return this.byId.get(id) ?? null; }

  childrenOf(id) {
    return [...(this.kids.get(id)?.values() ?? [])].sort((a, b) => compareNames(a.name, b.name));
  }

  /** "/A/B" -> id de la carpeta, o null si no existe. */
  resolve(path) {
    let id = ROOT;
    for (const segment of path.split('/').filter(Boolean)) {
      const next = this.child(id, segment);
      if (!next) return null;
      id = next.id;
    }
    return id;
  }

  pathOf(id) {
    const parts = [];
    const seen = new Set();
    for (let cur = this.byId.get(id); cur; cur = this.byId.get(cur.parent)) {
      if (seen.has(cur.id)) throw new Error('Jerarquía de carpetas circular');
      seen.add(cur.id);
      parts.push(cur.name);
    }
    return `/${parts.reverse().join('/')}`;
  }

  allPaths() {
    return [...this.byId.keys()].filter((id) => !this.hiddenIds.has(id)).map((id) => this.pathOf(id)).sort(compareNames);
  }

  /** Carpetas visibles cuyo nombre contiene `key` (ya normalizada con searchKey); primero las que empiezan por ella. */
  search(key, limit) {
    const starts = (f) => (searchKey(f.name).startsWith(key) ? 0 : 1);
    return [...this.byId.values()].filter((f) => !this.hiddenIds.has(f.id) && searchKey(f.name).includes(key))
      .sort((a, b) => starts(a) - starts(b) || compareNames(a.name, b.name)).slice(0, limit);
  }

  /** Carpeta y todo lo que cuelga de ella, incluidas las subcarpetas en la papelera. */
  subtree(id) {
    const out = [id];
    const seen = new Set(out);
    for (let i = 0; i < out.length; i += 1) for (const child of this.allKids.get(out[i]) ?? []) {
      if (!seen.has(child.id)) { seen.add(child.id); out.push(child.id); }
    }
    return out;
  }

  /** Carpetas enviadas a la papelera directamente (no las que solo cuelgan de otra eliminada). */
  trashedRoots() {
    return [...this.byId.values()].filter((f) => f.trashed && !this.hiddenIds.has(f.parent));
  }

  descendants(id) {
    const out = [id];
    const seen = new Set(out);
    for (let i = 0; i < out.length; i += 1) for (const child of this.childrenOf(out[i])) {
      if (!seen.has(child.id)) { seen.add(child.id); out.push(child.id); }
    }
    return out;
  }

  /** ¿`id` es `ancestor` o cuelga de él? */
  isWithin(id, ancestor) {
    const seen = new Set();
    for (let cur = id; cur && cur !== ROOT; cur = this.byId.get(cur)?.parent) {
      if (cur === ancestor) return true;
      if (seen.has(cur)) throw new Error('Jerarquía de carpetas circular');
      seen.add(cur);
    }
    return false;
  }

  insert({ id, msgId, parent, name }) {
    this.db.stmt('INSERT INTO folders (id, msg_id, parent, name) VALUES (?, ?, ?, ?)').run(id, msgId, parent, name);
    this.reload();
  }

  update(id, { parent, name, trashed = 0 }) {
    this.db.stmt('UPDATE folders SET parent = ?, name = ?, trashed = ? WHERE id = ?').run(parent, name, trashed, id);
    this.reload();
  }

  /** Estilo visual: tono (0-359, -1 = automático) e icono ('' = el de carpeta). */
  setStyle(id, { color, icon }) {
    this.db.stmt('UPDATE folders SET color = ?, icon = ? WHERE id = ?').run(color, icon, id);
    this.reload();
  }

  /** Tono heredado: el de la carpeta ancestro más cercana que tenga color, desplazado 14° por nivel; null si ninguna. */
  inheritedHue(id) {
    let level = 1;
    for (let cur = this.byId.get(this.byId.get(id)?.parent); cur; cur = this.byId.get(cur.parent), level += 1) {
      if (cur.color >= 0) return cur.color - (cur.color % 360) + ((cur.color % 360) + 14 * level) % 360; // misma tonalidad, tono desplazado
    }
    return null;
  }

  /** La carpeta se republicó en Telegram con otro mensaje. */
  setMsgId(id, msgId) {
    this.db.stmt('UPDATE folders SET msg_id = ? WHERE id = ?').run(msgId, id);
    this.reload();
  }

  remove(ids) {
    ids.forEach((id) => this.db.stmt('DELETE FROM folders WHERE id = ?').run(id));
    this.reload();
  }

  /** Alta desde la sincronización: tolera duplicados de nombre sufijando con el id del mensaje. */
  upsertFromSync({ id, msgId, parent, name, trashed = 0, color = -1, icon = '' }) {
    const sql = `INSERT INTO folders (id, msg_id, parent, name, trashed, color, icon) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET msg_id = excluded.msg_id, parent = excluded.parent, name = excluded.name, trashed = excluded.trashed, color = excluded.color, icon = excluded.icon`;
    try {
      this.db.stmt(sql).run(id, msgId, parent, name, trashed, color, icon);
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      this.db.stmt(sql).run(id, msgId, parent, `${name} (${msgId})`, trashed, color, icon);
    }
  }

  allMsgIds() { return this.db.stmt('SELECT msg_id AS id, id AS folderId FROM folders').all(); }
}
