// En qué se busca. Mismos ids que server/services/search.js.
export const SEARCH_SCOPES = [
  ['all', 'Todo', 'Buscar en todo…'], ['file', 'Archivos', 'Nombre de archivo…'], ['folder', 'Carpetas', 'Nombre de carpeta…'],
  ['album', 'Álbumes', 'Nombre de álbum…'], ['artist', 'Artistas', 'Nombre de artista…'],
];
export const scopePlaceholder = (scope) => (SEARCH_SCOPES.find(([id]) => id === scope) ?? SEARCH_SCOPES[0])[2];
