/** ¿Se puede cambiar el volumen de un <audio>? (No en iPhone/iPad: manda el sistema.) */
export function volumeWritable() {
  try { const a = new Audio(); a.volume = 0.5; return Math.abs(a.volume - 0.5) < 0.01; } catch { return false; }
}
