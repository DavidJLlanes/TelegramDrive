// Volumen final del elemento de audio = volumen del usuario × factores (igualado, fundido, entrada de la mezcla).
// El volumen del usuario se respeta: se recuerda el último valor que no puso el mezclador (deslizador, teclas…).
// En iPhone el volumen del elemento es de solo lectura: los factores no tienen efecto (el sistema manda).

/** ¿Se puede cambiar el volumen del elemento? (No en iPhone/iPad.) */
export function volumeWritable() {
  try { const a = new Audio(); a.volume = 0.5; return Math.abs(a.volume - 0.5) < 0.01; } catch { return false; }
}

export function createMixer(audio) {
  let base = audio.volume;
  let own = 0; // cambios hechos por el mezclador cuyo evento aún no llegó
  const factors = new Map();
  audio.addEventListener('volumechange', () => { if (own > 0) own -= 1; else base = audio.volume; });
  const apply = () => {
    let target = base;
    factors.forEach((f) => { target *= f; });
    target = Math.max(0, Math.min(1, target));
    if (Math.abs(audio.volume - target) > 0.004) {
      const before = audio.volume;
      audio.volume = target;
      if (audio.volume !== before) own += 1;
    }
  };
  return {
    /** Fija un factor 0–1 (1 o null lo quita). */
    set(name, value) {
      if (value === null || value === undefined || value >= 0.999) factors.delete(name); else factors.set(name, Math.max(0, value));
      apply();
    },
    get base() { return base; },
    apply,
  };
}
