/** Multiplicador de volumen (0–1) según la posición: sube al empezar y baja al acabar. Sin DOM. */
export function fadeGain(position, duration, seconds) {
  if (!seconds || !Number.isFinite(duration) || duration <= 0) return 1;
  const span = Math.min(seconds, duration / 2);
  const gain = Math.min(position / span, (duration - position) / span, 1);
  return Math.max(0, Math.min(1, gain));
}
