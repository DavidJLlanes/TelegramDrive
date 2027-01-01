// Búsqueda única y acotada. Álbum y artista miran solo las etiquetas ID3; archivo y carpeta, solo el nombre.
import { searchKey } from '../utils/text.js';
import { badRequest } from '../utils/errors.js';

export const SCOPES = Object.freeze(['all', 'file', 'folder', 'album', 'artist']);
const MAX_GROUP = 24; // carpetas, álbumes y artistas al buscar en todo
const MAX = 200;
const NOTHING = { files: [], folders: [], albums: [], artists: [] };

/** `fileDtos(rows)` y `folderDto(row)`: formato que espera el cliente. */
export function createSearch({ files, tree, library, fileDtos, folderDto }) {
  const has = (value, q) => searchKey(value ?? '').includes(q);
  const folders = (q, limit) => tree.search(q, limit).map(folderDto);

  const scopes = {
    all: (q) => ({
      files: fileDtos(files.search(q, MAX)), folders: folders(q, MAX_GROUP),
      albums: library.albums().filter((a) => a.album && has(a.album, q)).slice(0, MAX_GROUP),
      artists: library.artists().filter((a) => has(a.name, q)).slice(0, MAX_GROUP),
    }),
    file: (q) => ({ files: fileDtos(files.searchNames(q, MAX)) }),
    folder: (q) => ({ folders: folders(q, MAX) }),
    /** Álbumes con ese nombre y sus canciones. */
    album: (q) => {
      const names = files.tagValues('album', q);
      const found = new Set(names.map(searchKey));
      return { albums: library.albums().filter((a) => found.has(searchKey(a.album))).slice(0, MAX), files: fileDtos(files.withTag({ album: names }, MAX)) };
    },
    /** Artistas con ese nombre, sus álbumes y todas las canciones en las que salen (también en recopilatorios). */
    artist: (q) => {
      const artists = library.artists().filter((a) => has(a.name, q));
      const bands = artists.map((a) => a.name);
      const found = new Set(bands.map(searchKey));
      return {
        artists: artists.slice(0, MAX), albums: library.albums().filter((a) => a.album && found.has(searchKey(a.band))).slice(0, MAX),
        files: fileDtos(files.withTag({ artist: files.tagValues('artist', q), band: bands }, MAX)),
      };
    },
  };

  return (query, scope = 'all') => {
    if (!SCOPES.includes(scope)) throw badRequest('Filtro de búsqueda no válido');
    const q = searchKey(String(query)).trim();
    return q.length < 2 ? { ...NOTHING } : { ...NOTHING, ...scopes[scope](q) };
  };
}
