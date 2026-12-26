import { badRequest, notFound } from '../../utils/errors.js';
import { extractLyrics } from './embedded.js';

const normalize = (text) => String(text).replace(/\r\n?/g, '\n').replace(/\0/g, '').trim();

export function createService({ repo, catalog, tg, settings }) {
  const audio = (id) => {
    const file = catalog.getFile(id);
    if (file.kind !== 'audio') throw badRequest('Solo las canciones tienen letra');
    return file;
  };

  // «Canción.mp3» → «Canción.lrc» en la misma carpeta (como lo guardan muchos reproductores)
  const siblingLrc = async (id) => {
    const row = catalog.repo.get(id);
    if (!row) return '';
    const base = row.name.replace(/\.[^.]+$/, '').toLowerCase();
    const lrc = catalog.repo.inFolder(row.folder).find((f) => f.name.toLowerCase() === `${base}.lrc` && f.size > 0 && f.size <= 512 * 1024);
    if (!lrc) return '';
    const parts = [];
    for await (const chunk of tg.readRange(await tg.getMessage(lrc.id), 0, lrc.size - 1)) parts.push(chunk);
    return normalize(Buffer.concat(parts).toString('utf8').replace(/^\uFEFF/, ''));
  };

  return {
    get(id) { audio(id); return repo.get(Number(id)); },
    set(id, text) {
      audio(id);
      const clean = normalize(text);
      if (!clean) throw badRequest('La letra está vacía');
      if (clean.length > settings.maxChars) throw badRequest(`La letra supera los ${settings.maxChars} caracteres`);
      repo.upsert(Number(id), clean, 'manual');
      return repo.get(Number(id));
    },
    /** Quitar una letra es deliberado: la búsqueda automática no la vuelve a poner. */
    remove(id) { audio(id); repo.markTried(Number(id), 'removed'); return repo.remove(Number(id)); },
    /** Copia la letra que lleve el propio archivo. */
    async importEmbedded(id) {
      const file = audio(id);
      const message = await tg.getMessage(Number(id));
      const end = Math.min(file.size, settings.embeddedReadBytes) - 1;
      const parts = [];
      for await (const chunk of tg.readRange(message, 0, end)) parts.push(chunk);
      let text = (await extractLyrics(Buffer.concat(parts), file.name, file.size)).slice(0, settings.maxChars);
      if (!text) text = (await siblingLrc(Number(id))).slice(0, settings.maxChars);
      if (!text) throw notFound('Este archivo no trae la letra en sus etiquetas ni hay un .lrc con su nombre en la carpeta');
      repo.upsert(Number(id), text, 'file');
      return repo.get(Number(id));
    },
  };
}
