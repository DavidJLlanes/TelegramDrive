// Música en el cliente: análisis (BPM, tono, volumen), curvas de mezcla, recuento de escuchas y textos de las reglas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, camelot, gainFor, TARGET_DB } from '../public/js/features/music-analysis/core.js';
import { listened } from '../public/js/features/music-analysis/plays.js';
import { fadeIn, fadeOut, fadeOutAt } from '../public/js/features/audio-fx/crossfade.js';
import { describeRule, defaultRule, opsFor, PRESETS } from '../public/js/features/music-insights/rules-meta.js';
import { sanitizeRules } from '../server/features/insights/rules.js';

const SR = 22050;
function song(bpm, notes, seconds = 40, amp = 0.5) {
  const x = new Float32Array(SR * seconds);
  const beat = 60 / bpm;
  for (let i = 0; i < x.length; i += 1) {
    const t = i / SR; const tb = t % beat;
    const kick = tb < 0.12 ? Math.sin(2 * Math.PI * (50 + 80 * Math.exp(-tb * 40)) * tb) * Math.exp(-tb * 25) : 0;
    let pad = 0; for (const f of notes) pad += Math.sin(2 * Math.PI * f * t) * 0.08;
    x[i] = amp * (kick + pad);
  }
  return x;
}

test('análisis: BPM, tonalidad y volumen de una pista sintética', () => {
  const a = analyze([song(128, [220, 261.63, 329.63, 110])], SR);
  assert.equal(a.bpm, 128);
  assert.equal(a.tone, 'Am');
  const b = analyze([song(174, [185, 233.08, 277.18])], SR);
  assert.equal(b.bpm, 174);
  assert.equal(b.tone, 'F#');
  const quiet = analyze([song(128, [220], 20, 0.05)], SR);
  const loud = analyze([song(128, [220], 20, 0.9)], SR);
  assert.ok(loud.loudness - quiet.loudness > 20);
  assert.ok(quiet.gain > loud.gain);
});

test('análisis: silencio y ganancia limitada', () => {
  const a = analyze([new Float32Array(SR * 10)], SR);
  assert.deepEqual([a.bpm, a.tone, a.loudness], [0, '', -70]);
  assert.equal(gainFor(-40), 6);     // no se sube más de +6 dB
  assert.equal(gainFor(0), TARGET_DB); // -14 dB: dentro del límite de -15
  assert.equal(gainFor(-5), -9);
});

test('notación Camelot', () => {
  assert.deepEqual(['Am', 'C', 'F#m', 'B', 'x'].map(camelot), ['8A', '8B', '11A', '1B', '']);
});

test('mezcla: potencia constante y bajada final', () => {
  assert.equal(fadeIn(0), 0); assert.equal(fadeOut(0), 1);
  assert.ok(Math.abs(fadeIn(0.5) ** 2 + fadeOut(0.5) ** 2 - 1) < 1e-9);
  assert.equal(fadeIn(2), 1);
  assert.equal(fadeOutAt(190, 200, 8), 1);
  assert.equal(fadeOutAt(196, 200, 8), 0.5);
  assert.equal(fadeOutAt(200, 200, 8), 0);
});

test('una escucha cuenta a los 30 s o a la mitad si la canción es corta', () => {
  assert.equal(listened(29, 300), false);
  assert.equal(listened(30, 300), true);
  assert.equal(listened(20, 40), true);
  assert.equal(listened(10, NaN), false);
});

test('reglas del editor: textos y plantillas válidas para el servidor', () => {
  assert.equal(describeRule({ field: 'bpm', op: 'between', value: 125, to: 130 }), 'BPM entre 125 y 130');
  assert.equal(describeRule({ field: 'played', op: 'never' }), 'Escuchada: nunca');
  assert.equal(describeRule({ field: 'genre', op: 'contains', value: 'techno' }), 'Género contiene «techno»');
  assert.deepEqual(opsFor('played').map(([k]) => k), ['within', 'older', 'never']);
  for (const field of ['genre', 'bpm', 'tone', 'added', 'year']) assert.doesNotThrow(() => sanitizeRules({ rules: [{ ...defaultRule(field), value: defaultRule(field).value || 'x' }] }));
  for (const p of PRESETS) assert.doesNotThrow(() => sanitizeRules(p), p.name);
});
