// Catálogo de aspectos de un separador (datos puros). Debe coincidir con server/features/folder-groups/styles.js.
export const LINES = [
  ['solid', 'Fina'], ['fade', 'Difuminada'], ['thick', 'Gruesa'], ['double', 'Doble'], ['dots', 'Puntos'], ['dashes', 'Guiones'],
  ['wave', 'Onda'], ['zigzag', 'Zigzag'], ['neon', 'Neón'], ['band', 'Franja'], ['none', 'Sin línea'],
];
export const TITLES = [
  ['plain', 'Normal'], ['caps', 'Mayúsculas'], ['big', 'Titular'], ['pill', 'Píldora'],
  ['tab', 'Etiqueta'], ['gradient', 'Degradado'], ['outline', 'Contorno'], ['underline', 'Subrayado'],
];
export const ALIGNS = [['left', 'Izquierda'], ['center', 'Centro'], ['right', 'Derecha']];
export const NEW_GROUP = { name: '', line: 'solid', title: 'plain', align: 'left', color: -1 };
export const groupLabel = (g) => g.name || 'Separador sin nombre';

/** Reparte las carpetas de la pantalla: `loose` (sin grupo, van arriba) y cada grupo con las suyas, sin cambiar el orden en que llegan. */
export function splitFolders(folders, groups) {
  const owner = new Map((groups ?? []).flatMap((g) => g.folders.map((id) => [id, g.id])));
  return {
    loose: folders.filter((f) => !owner.has(f.id)),
    groups: (groups ?? []).map((group) => ({ group, folders: folders.filter((f) => owner.get(f.id) === group.id) })),
  };
}
