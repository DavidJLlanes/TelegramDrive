import { badRequest, notFound } from '../../utils/errors.js';
import { normalizePath } from '../../utils/paths.js';
import { parseColor } from '../../utils/folder-style.js';
import { ALIGNS, LINES, TITLES } from './styles.js';

const MAX_NAME = 60;
const MAX_GROUPS = 50; // por carpeta
const NEW = { name: '', line: 'solid', title: 'plain', align: 'left', color: -1 };

export function createService({ repo, tree }) {
  const need = (id) => repo.get(Number(id)) ?? (() => { throw notFound('El separador ya no existe'); })();
  const parentOf = (path) => tree.resolve(normalizePath(path)) ?? (() => { throw notFound('La carpeta no existe'); })();
  const oneOf = (list, value, what) => { if (!list.includes(value)) throw badRequest(`${what} no válido`); return value; };

  /** Aspecto completo: lo que no venga en `raw` se queda como en `base`. */
  function clean(raw, base) {
    const v = { ...base };
    if ('name' in raw) v.name = String(raw.name ?? '').trim().replace(/\s+/g, ' ');
    if (v.name.length > MAX_NAME) throw badRequest(`El nombre no puede pasar de ${MAX_NAME} caracteres`);
    if ('line' in raw) v.line = oneOf(LINES, raw.line, 'Separador');
    if ('title' in raw) v.title = oneOf(TITLES, raw.title, 'Estilo del nombre');
    if ('align' in raw) v.align = oneOf(ALIGNS, raw.align, 'Posición del nombre');
    if ('color' in raw) v.color = parseColor(raw.color) ?? (() => { throw badRequest('Color no válido'); })();
    if (!v.name && v.line === 'none') throw badRequest('Ponle un nombre o elige una línea: si no, el separador no se vería');
    return v;
  }

  const kidsOf = (parent) => new Set(tree.childrenOf(parent).map((f) => f.id));
  /** Solo carpetas visibles de esa misma pantalla; lo demás se ignora. */
  function pick(ids, parent) {
    if (!Array.isArray(ids)) throw badRequest('Indica las carpetas');
    const kids = kidsOf(parent);
    return [...new Set(ids.map(String))].filter((id) => kids.has(id));
  }

  /** Grupos de una carpeta en su orden, cada uno con los ids de sus carpetas (solo las que siguen ahí). */
  function of(parent) {
    const groups = repo.inParent(parent);
    if (!groups.length) return [];
    const kids = kidsOf(parent);
    return groups.map(({ parent: _parent, ...g }) => ({ ...g, folders: repo.members(g.id).filter((id) => kids.has(id)) }));
  }

  /** Deja el grupo exactamente con esas carpetas. Las que están en la papelera conservan su sitio por si se restauran. */
  function setMembers(group, ids) {
    const wanted = new Set(pick(ids, group.parent));
    const kids = kidsOf(group.parent);
    repo.members(group.id).filter((id) => kids.has(id) && !wanted.has(id)).forEach((id) => repo.release(id));
    wanted.forEach((id) => repo.assign(id, group.id));
  }

  return {
    of,
    create(path, raw = {}) {
      const parent = parentOf(path);
      if (repo.inParent(parent).length >= MAX_GROUPS) throw badRequest(`Hasta ${MAX_GROUPS} separadores por carpeta`);
      const look = clean(raw, NEW);
      return repo.tx(() => {
        const id = repo.create({ parent, ...look });
        if (raw.folders) setMembers({ id, parent }, raw.folders);
        return { id };
      });
    },
    update(id, raw = {}) {
      const group = need(id);
      const look = clean(raw, group);
      repo.tx(() => {
        repo.update(group.id, look);
        if (raw.folders) setMembers(group, raw.folders);
      });
      return { id: group.id };
    },
    /** Sube (-1) o baja (1) un puesto el separador con sus carpetas. */
    move(id, dir) {
      if (dir !== 1 && dir !== -1) throw badRequest('Indica si sube o baja');
      const group = need(id);
      const order = repo.inParent(group.parent).map((g) => g.id);
      const from = order.indexOf(group.id);
      const to = from + dir;
      if (to < 0 || to >= order.length) return { moved: false };
      [order[from], order[to]] = [order[to], order[from]];
      repo.tx(() => order.forEach((gid, i) => repo.setPos(gid, i + 1)));
      return { moved: true };
    },
    /** Quita el separador; sus carpetas se quedan, sin grupo. */
    remove(id) { const group = need(id); repo.tx(() => repo.remove(group.id)); return { removed: true }; },
    /** Lleva carpetas a un grupo de su misma pantalla (`id` null = sin grupo). */
    assign(path, ids, id = null) {
      const parent = parentOf(path);
      if (id !== null && need(id).parent !== parent) throw badRequest('Ese separador es de otra carpeta');
      const list = pick(ids, parent);
      repo.tx(() => list.forEach((f) => (id === null ? repo.release(f) : repo.assign(f, Number(id)))));
      return { updated: list.length };
    },
  };
}
