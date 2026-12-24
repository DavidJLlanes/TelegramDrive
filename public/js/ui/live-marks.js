// Cambios que no obligan a rehacer una lista: qué suena y qué está seleccionado. Se tocan solo las tarjetas afectadas.
const cards = (root, id) => root.querySelectorAll(`[data-id="${CSS.escape(String(id))}"]`);

/** Pasa la marca «suena» de la canción `from` a la canción `to` (tarjetas y filas). */
export function markPlaying(root, from, to) {
  if (from != null) cards(root, from).forEach((el) => el.classList.remove('playing'));
  if (to != null) cards(root, to).forEach((el) => el.classList.add('playing'));
}

function mark(el, on) {
  el.classList.toggle('selected', on);
  el.querySelector(':scope > .check')?.setAttribute('aria-checked', String(on));
}

/** Actualiza las tarjetas cuya selección cambió entre dos listas de claves (`f:<id>` archivo, `d:<ruta>` carpeta). */
export function markSelected(root, before, after) {
  const was = new Set(before); const now = new Set(after);
  const flip = (key, on) => {
    const value = key.slice(2);
    const list = key.startsWith('f:') ? cards(root, value) : root.querySelectorAll(`.sleeve[data-path="${CSS.escape(value)}"]`);
    list.forEach((el) => mark(el, on));
  };
  for (const key of was) if (!now.has(key)) flip(key, false);
  for (const key of now) if (!was.has(key)) flip(key, true);
}
