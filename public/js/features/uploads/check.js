// Comprobación de repetidos por tandas. Sin DOM ni red: recibe `post(ruta, cuerpo)`.
const dirOf = (rel) => rel.split('/').slice(0, -1).join('/');
const MAX_BYTES = 150 * 1024; // el servidor admite 256 KB por petición
const MAX_ITEMS = 1000;

/** Parte la lista en tandas por peso real (los acentos ocupan más) y número. */
export function batches(items) {
  const encoder = new TextEncoder();
  const out = [];
  let current = null; let bytes = 0;
  items.forEach((item, i) => {
    const size = encoder.encode(JSON.stringify(item)).length + 1;
    if (!current || bytes + size > MAX_BYTES || current.list.length >= MAX_ITEMS) { current = { start: i, list: [] }; bytes = 0; out.push(current); }
    current.list.push(item); bytes += size;
  });
  return out;
}

/** Pregunta al servidor qué entradas ya existen en el destino, por tandas (el servidor limita el tamaño de cada petición).
 *  Si una tanda falla, sus archivos se tratan como nuevos (la comprobación es opcional). */
export async function checkInBatches(base, entries, post) {
  const items = entries.map(({ file, rel, name }) => ({ dir: dirOf(rel || ''), name: name ?? file.name, size: file.size }));
  const out = { same: [], differs: [] };
  for (const { start, list } of batches(items)) {
    try {
      const r = await post('files/check', { parent: base, items: list });
      out.same.push(...r.same.map((i) => i + start));
      out.differs.push(...r.differs.map((i) => i + start));
    } catch { /* se suben igualmente */ }
  }
  return out;
}
