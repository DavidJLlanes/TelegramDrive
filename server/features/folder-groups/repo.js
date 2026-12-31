/** Acceso a datos de los separadores (solo SQL). Las carpetas se guardan por su id, que no cambia al renombrarlas ni al moverlas. */
export function createRepo(db) {
  const FIELDS = 'id, parent, name, line, title, align, color';
  return {
    tx: (fn) => db.tx(fn),
    inParent: (parent) => db.stmt(`SELECT ${FIELDS} FROM folder_groups WHERE parent = ? ORDER BY pos, id`).all(parent),
    get: (id) => db.stmt(`SELECT ${FIELDS} FROM folder_groups WHERE id = ?`).get(id) ?? null,
    create: ({ parent, name, line, title, align, color }) => Number(db.stmt(`INSERT INTO folder_groups (parent, name, line, title, align, color, pos)
      VALUES (?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(pos), 0) + 1 FROM folder_groups WHERE parent = ?))`).run(parent, name, line, title, align, color, parent).lastInsertRowid),
    update: (id, { name, line, title, align, color }) => db.stmt('UPDATE folder_groups SET name = ?, line = ?, title = ?, align = ?, color = ? WHERE id = ?').run(name, line, title, align, color, id),
    setPos: (id, pos) => db.stmt('UPDATE folder_groups SET pos = ? WHERE id = ?').run(pos, id),
    remove: (id) => {
      db.stmt('DELETE FROM folder_group_items WHERE group_id = ?').run(id);
      db.stmt('DELETE FROM folder_groups WHERE id = ?').run(id);
    },
    members: (id) => db.stmt('SELECT folder FROM folder_group_items WHERE group_id = ?').all(id).map((r) => r.folder),
    assign: (folder, id) => db.stmt('INSERT INTO folder_group_items (folder, group_id) VALUES (?, ?) ON CONFLICT(folder) DO UPDATE SET group_id = excluded.group_id').run(folder, id),
    release: (folder) => db.stmt('DELETE FROM folder_group_items WHERE folder = ?').run(folder),
  };
}
