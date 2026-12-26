// Lectura de etiquetas de audio (ID3v2/ID3v1, Vorbis, MP4…) descargando solo el principio del archivo.
import { parseBuffer } from 'music-metadata';

const HEAD = 64 * 1024;            // primera lectura
const MAX_TAG = 6 * 1024 * 1024;   // tope para cabeceras ID3v2 grandes (portadas incrustadas)
const MAX_COVER = 8 * 1024 * 1024;

const clean = (value, max = 200) => String(value ?? '').replace(/\0/g, '').trim().slice(0, max);
const int = (value) => (Number.isInteger(value) && value > 0 && value < 100000 ? value : 0);

/** Tamaño total de la cabecera ID3v2 (0 si no hay). */
export function id3v2Size(buf) {
  if (buf.length < 10 || buf.toString('latin1', 0, 3) !== 'ID3') return 0;
  const size = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
  return size + 10;
}

/** ID3v1: bloque fijo de 128 bytes al final del archivo. */
export function parseId3v1(buf) {
  if (buf.length < 128 || buf.toString('latin1', 0, 3) !== 'TAG') return null;
  const field = (from, to) => clean(buf.toString('latin1', from, to));
  const zeroTrack = buf[125] === 0 && buf[126] !== 0;
  return { title: field(3, 33), artist: field(33, 63), album: field(63, 93), year: int(Number(field(93, 97))), track: zeroTrack ? buf[126] : 0 };
}

async function bytes(tg, message, start, end) {
  const parts = [];
  for await (const chunk of tg.readRange(message, start, end)) parts.push(chunk);
  return Buffer.concat(parts);
}

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#', Cb: 'B', Fb: 'E' };
// Camelot (1A–12B) → nota: A = menor, B = mayor
const CAMELOT_MINOR = ['G#', 'D#', 'A#', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const CAMELOT_MAJOR = ['B', 'F#', 'C#', 'G#', 'D#', 'A#', 'F', 'C', 'G', 'D', 'A', 'E'];

/** Tonalidad de la etiqueta TKEY en formato «Am» / «F#» ('' si no se entiende). Acepta «A minor», «Bbm», «8A»… */
export function toneOf(raw) {
  const t = String(raw ?? '').trim().replace(/♯/g, '#').replace(/♭/g, 'b');
  const cam = /^(1[0-2]|[1-9])\s*([AB])$/i.exec(t);
  if (cam) return cam[2].toUpperCase() === 'A' ? `${CAMELOT_MINOR[cam[1] - 1]}m` : CAMELOT_MAJOR[cam[1] - 1];
  const m = /^([A-Ga-g])([#b]?)\s*(m|min|minor|maj|major)?$/i.exec(t);
  if (!m) return '';
  let note = m[1].toUpperCase() + m[2];
  note = FLAT[note] ?? note;
  if (!NOTES.includes(note)) return '';
  return /^m(in(or)?)?$/i.test(m[3] ?? '') && !/^maj/i.test(m[3] ?? '') ? `${note}m` : note;
}

function normalize(common) {
  const artist = clean(common.artist);
  const band = clean(common.albumartist) || artist;
  return {
    title: clean(common.title), artist, band, album: clean(common.album), genre: clean(common.genre?.[0], 80),
    track: int(common.track?.no), disc: int(common.disk?.no), year: int(common.year),
    bpm: Math.round(Number(common.bpm) || 0), key: toneOf(common.key), // TBPM / TKEY: mandan sobre lo medido
  };
}

const hasAny = (t) => Boolean(t.title || t.artist || t.album);

/** Duración en segundos. Con MP3 de tasa constante se calcula con el tamaño total (solo hemos leído el principio). */
function durationOf(format, size, tagBytes) {
  if (format.container === 'MPEG' && format.codecProfile === 'CBR' && format.bitrate) return Math.max(0, ((size - tagBytes) * 8) / format.bitrate);
  if (['MPEG', 'FLAC', 'M4A', 'mp4'].some((c) => String(format.container).includes(c)) && format.duration) return format.duration;
  return 0;
}

/** Devuelve { tags, cover, duration }; `tags` es null si el archivo no tiene etiquetas legibles. */
export async function readTags(tg, message, name) {
  const size = Number(message.media.document.size);
  if (size === 0) return { tags: null, duration: 0 };
  let head = await bytes(tg, message, 0, Math.min(size, HEAD) - 1);
  const wanted = id3v2Size(head);
  if (wanted > head.length) head = await bytes(tg, message, 0, Math.min(size, wanted, MAX_TAG) - 1);

  let tags = null;
  let cover = null;
  let duration = 0;
  try {
    const { common, format } = await parseBuffer(head, { path: name, size }, { duration: true, skipPostHeaders: true });
    tags = normalize(common);
    duration = durationOf(format, size, wanted);
    const picture = common.picture?.[0];
    if (picture && picture.data.length <= MAX_COVER && /^image\/(jpe?g|png)$/i.test(picture.format)) cover = Buffer.from(picture.data);
  } catch { /* formato sin cabecera al inicio o truncado */ }

  if ((!tags || !hasAny(tags)) && size > 128) {
    const v1 = parseId3v1(await bytes(tg, message, size - 128, size - 1));
    if (v1) tags = { ...tags, ...v1, band: v1.artist, disc: 0, genre: tags?.genre ?? '' };
  }
  return tags && hasAny(tags) ? { tags, cover, duration } : { tags: null, duration };
}
