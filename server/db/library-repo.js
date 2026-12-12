import { compareNames } from '../utils/text.js';
import { COLS } from './files-repo.js';

const BASE = "kind = 'audio' AND tagged = 1 AND hidden = 0";
// Álbumes y canciones incluyen también las canciones sin etiquetas (tagged = 2) o sin álbum ni artista: su álbum de respaldo
// es el nombre de su carpeta (o «Sin carpeta» en la raíz), y en el reproductor salen con el nombre del archivo como título.
const ALL = "f.kind = 'audio' AND f.tagged IN (1, 2) AND f.hidden = 0";
const ALBUM = "CASE WHEN f.album = '' AND f.band = '' THEN COALESCE(fo.name, 'Sin carpeta') ELSE f.album END COLLATE NOCASE";
const FROM = 'files f LEFT JOIN folders fo ON fo.id = f.folder';
const F_COLS = COLS.split(', ').map((c) => (c === 'album' ? `${ALBUM} AS album` : `f.${c}`)).join(', ');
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
    return this.db.stmt(`SELECT ${ALBUM} AS album, f.band AS band, MAX(f.year) AS year, COUNT(*) AS tracks, MIN(CASE WHEN f.thumb = 1 THEN f.msg_id END) AS cover
      FROM ${FROM} WHERE ${where.join(' AND ')} GROUP BY ${ALBUM}, f.band`).all(...args).sort((a, b) => compareNames(a.album, b.album) || compareNames(a.band, b.band));
  }

  tracks({ band, album, genre }) {
    const where = [ALL];
    const args = [];
    if (band !== undefined) { where.push('f.band = ?'); args.push(band); }
    if (album !== undefined) { where.push(`${ALBUM} = ?`); args.push(album); }
    if (genre) { where.push('f.genre = ?'); args.push(genre); }
    return this.db.stmt(`SELECT ${F_COLS} FROM ${FROM} WHERE ${where.join(' AND ')} LIMIT 10000`).all(...args);
  }
}
