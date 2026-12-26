import { parseBuffer } from 'music-metadata';

const stamp = (ms) => { const t = Math.max(0, Math.round(ms / 10)); return `[${String(Math.floor(t / 6000)).padStart(2, '0')}:${String(Math.floor(t / 100) % 60).padStart(2, '0')}.${String(t % 100).padStart(2, '0')}]`; };
/** Letra sincronizada (SYLT) → formato LRC «[mm:ss.cc] verso». */
export const toLrc = (lines) => lines.filter((l) => String(l.text ?? '').trim()).map((l) => `${stamp(Number(l.timestamp) || 0)}${String(l.text).replace(/\0/g, '').trim()}`).join('\n');

/** Letra incrustada en las etiquetas (ID3 USLT, Vorbis LYRICS, MP4 ©lyr…) de la cabecera de un archivo; '' si no hay. */
export async function extractLyrics(head, name, size) {
  try {
    const { common } = await parseBuffer(head, { path: name, size }, { skipPostHeaders: true, duration: false });
    const list = common.lyrics ?? [];
    const synced = list.find((l) => Array.isArray(l?.syncText) && l.syncText.length && l.timeStampFormat === 2); // SYLT en milisegundos
    if (synced) return toLrc(synced.syncText);
    const first = list.map((l) => (typeof l === 'string' ? l : l?.text)).find((t) => t && t.trim());
    return String(first ?? '').replace(/\0/g, '').replace(/\r\n?/g, '\n').trim();
  } catch { return ''; }
}
