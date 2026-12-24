// Textos de una pista a partir de sus etiquetas (con el nombre de archivo como alternativa).
import { stripExtension, formatBytes, formatDate, formatTime } from './format.js';

export const trackTitle = (file) => file.tags?.title || stripExtension(file.name);

export function trackSubtitle(file) {
  const t = file.tags;
  return [t?.artist, t?.album].filter(Boolean).join(' · ');
}

export const trackNumber = (file) => {
  if (file.tags?.track) return String(file.tags.track).padStart(2, '0');
  const m = /^\s*(\d{1,3})(?=\D)/.exec(file.name);
  return m ? m[1].padStart(2, '0') : null;
};

/** Nombre que se enseña en las tarjetas: el título de la canción; en el resto, el nombre del archivo tal cual. */
export const displayName = (file) => (file.kind === 'audio' ? trackTitle(file) : file.name);

/** Dos datos breves bajo el nombre: artista y duración en la música; tamaño y fecha en lo demás. */
export function displayMeta(file) {
  const t = file.kind === 'audio' ? file.tags : null;
  if (!t?.artist && !t?.duration) return [formatBytes(file.size), formatDate(file.date)];
  return [t.artist, t.duration ? formatTime(t.duration) : formatBytes(file.size)].filter(Boolean);
}
