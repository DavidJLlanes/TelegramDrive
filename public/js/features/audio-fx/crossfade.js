// Mezcla entre canciones: los últimos segundos de una suenan a la vez que el principio de la siguiente.
// El reproductor tiene un único <audio> (lo usan la cola, la pantalla de bloqueo, la onda…), así que la cola de la canción que
// acaba la toca un segundo elemento «fantasma» con el mismo archivo, colocado justo donde va el principal; en ese instante el
// principal pasa a la siguiente y sube de volumen mientras el fantasma baja. Necesita poder cambiar el volumen del elemento
// (en iPhone no se puede): ahí, y cuando no hay siguiente canción, solo se baja el volumen al final.

const PREPARE = 6;       // segundos de antelación para preparar el fantasma
const MIN_TRACK = 30;    // pistas más cortas no se mezclan

/** Curva de potencia constante (la suma suena igual de fuerte a mitad de la mezcla). `t` 0→1. Sin DOM. */
export const fadeIn = (t) => Math.sin((Math.max(0, Math.min(1, t)) * Math.PI) / 2);
export const fadeOut = (t) => Math.cos((Math.max(0, Math.min(1, t)) * Math.PI) / 2);
/** Factor de volumen al final de una pista que no se mezcla: baja en los últimos `span` segundos. */
export const fadeOutAt = (position, duration, span) => Math.max(0, Math.min(1, (duration - position) / span));

export function createCrossfade(audio, mixer, { seconds, supported, hasNext, mixNext }) {
  let ghost = null;      // { el, start, ready }
  let ramp = 0;          // requestAnimationFrame/intervalo de la mezcla en curso
  let mixing = false;

  const stopGhost = () => { if (ghost) { ghost.el.pause(); ghost.el.removeAttribute('src'); ghost.el.load(); ghost = null; } };
  const cancel = () => { clearInterval(ramp); ramp = 0; mixing = false; stopGhost(); mixer.set('xfade', null); };

  function prepare(span) {
    const el = new Audio();
    el.preload = 'auto';
    const start = Math.max(0, audio.duration - span);
    ghost = { el, start, ready: false, src: audio.currentSrc };
    el.src = audio.currentSrc;
    el.addEventListener('loadedmetadata', () => { el.currentTime = start; }, { once: true });
    el.addEventListener('seeked', () => { if (ghost?.el === el) ghost.ready = true; }, { once: true });
    el.addEventListener('error', () => { if (ghost?.el === el) stopGhost(); }, { once: true });
  }

  function begin(span) {
    const g = ghost;
    mixing = true;
    g.el.volume = audio.volume;
    g.el.play().catch(cancel);
    const startVolume = audio.volume;
    if (!mixNext()) { cancel(); return; }
    mixer.set('xfade', 0);
    const t0 = performance.now();
    clearInterval(ramp);
    ramp = setInterval(() => {
      const t = (performance.now() - t0) / (span * 1000);
      mixer.set('xfade', fadeIn(t));
      if (ghost?.el === g.el) g.el.volume = Math.max(0, Math.min(1, startVolume * fadeOut(t)));
      if (t >= 1) { clearInterval(ramp); ramp = 0; mixing = false; mixer.set('xfade', null); if (ghost?.el === g.el) stopGhost(); }
    }, 40);
  }

  audio.addEventListener('timeupdate', () => {
    const span = seconds();
    const d = audio.duration;
    if (!span || !Number.isFinite(d) || d < MIN_TRACK) { mixer.set('fade', null); return; }
    const left = d - audio.currentTime;
    const canMix = supported && hasNext();
    // Sin siguiente canción (o sin poder mezclar): solo baja al final
    mixer.set('fade', canMix ? null : fadeOutAt(audio.currentTime, d, span));
    if (!canMix || mixing || audio.paused) return;
    if (!ghost && left <= span + PREPARE && left > span) prepare(span);
    if (ghost && ghost.src !== audio.currentSrc) stopGhost();
    if (ghost?.ready && audio.currentTime >= ghost.start - 0.05) begin(Math.min(span, left));
  });
  // Saltar, buscar o pausar a mano en mitad de la preparación: se descarta
  audio.addEventListener('seeking', () => { if (!mixing) stopGhost(); });
  audio.addEventListener('emptied', () => { if (!mixing) cancel(); });
  return { cancel, get mixing() { return mixing; } };
}
