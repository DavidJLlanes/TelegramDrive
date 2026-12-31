import { createRepo } from './repo.js';
import { createService } from './service.js';
import { createRoutes } from './routes.js';

/** Separadores: grupos de carpetas dentro de una misma pantalla. Son presentación, así que viven en el servidor (con el índice y sus copias), no en Telegram. */
export default {
  name: 'folder-groups',
  migrations: [{
    id: '080-folder-groups',
    up(db) {
      db.exec(`
        CREATE TABLE folder_groups (
          id     INTEGER PRIMARY KEY AUTOINCREMENT,
          parent TEXT NOT NULL,
          name   TEXT NOT NULL DEFAULT '',
          line   TEXT NOT NULL,
          title  TEXT NOT NULL,
          align  TEXT NOT NULL,
          color  INTEGER NOT NULL DEFAULT -1,
          pos    INTEGER NOT NULL
        );
        CREATE INDEX folder_groups_parent ON folder_groups (parent, pos);
        CREATE TABLE folder_group_items (
          folder   TEXT PRIMARY KEY,
          group_id INTEGER NOT NULL
        );
        CREATE INDEX folder_group_items_group ON folder_group_items (group_id);`);
    },
  }],
  create({ db, catalog }) {
    const service = createService({ repo: createRepo(db), tree: catalog.tree });
    catalog.folderGroups = service; // la lista de una carpeta incluye sus grupos
    return { router: createRoutes(service), api: service };
  },
};
