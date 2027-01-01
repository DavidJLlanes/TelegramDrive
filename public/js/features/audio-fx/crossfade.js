// Mezcla entre canciones: los últimos segundos de una suenan a la vez que el principio de la siguiente (players/deck.js pone los dos platos).
// La siguiente se carga con antelación y la que acaba no baja hasta que la nueva suena de verdad: si Telegram tarda, la mezcla es más corta, nunca un hueco.
// Necesita cambiar el volumen del elemento, y en iPhone no se puede: ahí no hace nada. Si no hay siguiente, solo baja al final.

const PREPARE = 20;      // segundos de antelación para cargar la siguiente
const MIN_TRACK = 30;    // las pistas más cortas no se mezclan
const SETTLE = 700;      // ms sin mover la posición a mano antes de empezar a mezclar
const STEP = 40;         // ms entre pasos de volumen

/** Curva de potencia constante (la suma suena igual de fuerte a mitad de la mezcla). `t` 0→1. Sin DOM. */
export const fadeIn = (t) => Math.sin((Math.max(0, Math.min(1, t)) * Math.PI) / 2);
export const fadeOut = (t) => Math.cos((Math.max(0, Math.min(1, t)) * Math.PI) / 2);
/** Factor de volumen al final de una pista que no se mezcla: baja en los últimos `span` segundos. */
export const fadeOutAt = (position, duration, span) => Math.max(0, Math.min(1, (duration - position) / span));

/** `deck`: reproductor · `seconds()`: duración elegida (0 = no) · `nextUrl()`: la que sonaría sola después, o null · `mixNext()`: pasa a ella dejando sonar la actual. */
export function createCrossfade(deck, { seconds, supported, nextUrl, mixNext, now = () => performance.now() }) {
  let timer = 0;
  let mix = null;      // { tail, head, turn, span, t, at, sounding }
  let movedAt = -Infinity;

  const run = () => { if (!timer) timer = setInterval(tick, STEP); };
  const rest = () => { clearInterval(timer); timer = 0; };
  const finish = () => { if (mix) { if (deck.turn === mix.turn) deck.setFactor('xfade', null); mix = null; } };

  /** Un paso de la mezcla. Avanza con la posición de la canción que acaba: si se pausa, la mezcla también espera. */
  function stepMix() {
    if (deck.turn !== mix.turn) { mix = null; return; } // se cambió de canción a mano
    const elapsed = (now() - mix.at) / 1000; mix.at = now();
    if (!mix.sounding) { // hasta que la nueva no suena de verdad, la que acaba sigue a su volumen
      if (!(mix.head.currentTime > 0) && deck.tail === mix.tail) return;
      mix.sounding = true;
      mix.span = Math.max(0.3, mix.tail.duration - mix.tail.currentTime) || 0.3;
    }
    if (deck.tail === mix.tail) mix.t = Math.max(mix.t, 1 - (mix.tail.duration - mix.tail.currentTime) / mix.span);
    else if (!deck.paused) mix.t += elapsed; // la cola acabó antes de lo que decía su duración: la nueva termina de subir en un instante
    if (mix.t >= 1) { if (deck.tail === mix.tail) deck.dropTail(); finish(); return; }
    deck.setFactor('xfade', fadeIn(mix.t));
    if (deck.tail === mix.tail) deck.setFactor('xfade', fadeOut(mix.t), mix.tail);
  }

  function tick() {
    if (mix) { stepMix(); if (mix) { run(); return; } }
    const span = supported ? seconds() : 0;
    const d = deck.duration;
    if (!span || !Number.isFinite(d) || d < MIN_TRACK) { deck.setFactor('fade', null); deck.uncue(); rest(); return; }
    const left = d - deck.currentTime;
    const url = nextUrl();
    deck.setFactor('fade', url ? null : fadeOutAt(deck.currentTime, d, span));
    if (left > span || deck.paused) rest(); else run();
    if (!url || left > span + PREPARE) { deck.uncue(); return; }
    deck.cue(url); // si la cola cambia, se prepara la nueva siguiente
    if (left > span || left <= 0.1 || deck.paused || deck.seeking || now() - movedAt < SETTLE || !deck.ready(url)) return;
    const tail = deck.element;
    // El volumen se pone antes de que suene nada: la nueva entra desde cero
    mix = { tail, head: null, turn: 0, span: left, t: 0, at: now(), sounding: false };
    if (!mixNext()) { mix = null; return; }
    mix.head = deck.element; mix.turn = deck.turn;
    deck.setFactor('xfade', 0);
    run();
  }

  deck.addEventListener('timeupdate', tick);
  deck.addEventListener('seeking', () => { movedAt = now(); });
  return { tick, get mixing() { return mix !== null; } };
}
