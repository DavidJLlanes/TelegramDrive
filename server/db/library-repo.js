import { compareNames } from '../utils/text.js';
import { COLS } from './files-repo.js';

const BASE = "kind = 'audio' AND tagged = 1 AND hidden = 0";
// Álbumes y canciones incluyen también las canciones sin etiquetas (tagged = 2) o sin álbum ni artista. Su álbum de respaldo es
// el nombre de su carpeta (o «Sin carpeta» en la raíz) y su artista, la ruta de la carpeta que la contiene: así dos subcarpetas
// que se llaman igual («CD1» dentro de dos artistas) son álbumes distintos. En el reproductor salen con el nombre del archivo.
const ALL = "f.kind = 'audio' AND f.tagged IN (1, 2) AND f.hidden = 0";
const FALLBACK = "f.album = '' AND f.band = ''";
const ALBUM = `CASE WHEN ${FALLBACK} THEN COALESCE(fo.name, 'Sin carpeta') ELSE f.album END COLLATE NOCASE`;
const BAND = `CASE WHEN ${FALLBACK} THEN COALESCE(pp.path, '') ELSE f.band END COLLATE NOCASE`;
const PATHS = `WITH RECURSIVE fp(id, path) AS (
  SELECT id, name FROM folders WHERE parent = 'root'
  UNION ALL SELECT c.id, fp.path || '/' || c.name FROM folders c JOIN fp ON c.parent = fp.id)`;
const FROM = 'files f LEFT JOIN folders fo ON fo.id = f.folder LEFT JOIN fp pp ON pp.id = fo.parent';
const F_COLS = COLS.split(', ').map((c) => ({ album: `${ALBUM} AS album`, band: `${BAND} AS band` }[c] ?? `f.${c}`)).join(', ');
const byName = (key) => (a, b) => compareNames(a[key], b[key]);

/** Consultas agrupadas por etiquetas (artista, álbum, género). */
export class LibraryRepo {
  constructor(db) { this.db = db; }

  artists() {
    return this.db.stmt(`SELECT band AS name, COUNT(DISTINCT album) AS albums, COUNT(*) AS tracks, MIN(CASE WHEN thumb = 1 THEN msg_id END) AS cover
      FROM files WHERE ${BASE} AND band != '' GROUP BY band`).all().sort(byName('name'));
  }

  genres() {
    return this.db.stmt(`SELECT genre AS name, COUNT(*) AS tracks FROM files WHERE ${BASE} AND genre != '' GROUP BY genre`).all().sort(byName('name'));
  }

  /** Álbumes; con `band` incluye también las canciones sueltas de ese artista (álbum vacío). */
  albums({ band, genre } = {}) {
    const where = [ALL];
    const args = [];
    if (band) { where.push('f.band = ?'); args.push(band); } else where.push(`${ALBUM} != ''`);
    if (genre) { where.push('f.genre = ?'); args.push(genre); }
    return this.db.stmt(`${PATHS} SELECT ${ALBUM} AS album, ${BAND} AS band, MAX(f.year) AS year, COUNT(*) AS tracks, MIN(CASE WHEN f.thumb = 1 THEN f.msg_id END) AS cover
      FROM ${FROM} WHERE ${where.join(' AND ')} GROUP BY ${ALBUM}, ${BAND}`).all(...args).sort((a, b) => compareNames(a.album, b.album) || compareNames(a.band, b.band));
  }

  tracks({ band, album, genre }) {
    const where = [ALL];
    const args = [];
    if (band !== undefined) { where.push(`${BAND} = ?`); args.push(band); }
    if (album !== undefined) { where.push(`${ALBUM} = ?`); args.push(album); }
    if (genre) { where.push('f.genre = ?'); args.push(genre); }
    return this.db.stmt(`${PATHS} SELECT ${F_COLS} FROM ${FROM} WHERE ${where.join(' AND ')} LIMIT 10000`).all(...args);
  }
}
