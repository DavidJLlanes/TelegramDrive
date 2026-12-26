// Análisis de una canción ya decodificada: volumen percibido, BPM y tonalidad. Funciones puras (sin DOM): las usa el worker y los tests.
export const TARGET_DB = -14;                 // volumen de referencia al igualar (aprox. LUFS)
const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const CAMELOT_MINOR = ['5A', '12A', '7A', '2A', '9A', '4A', '11A', '6A', '1A', '8A', '3A', '10A']; // por nota, de C a B
const CAMELOT_MAJOR = ['8B', '3B', '10B', '5B', '12B', '7B', '2B', '9B', '4B', '11B', '6B', '1B'];

/** «Am» → «8A» (notación de los DJ). */
export function camelot(tone) {
  const m = /^([A-G]#?)(m?)$/.exec(tone ?? '');
  if (!m) return '';
  const i = NOTES.indexOf(m[1]);
  return m[2] ? CAMELOT_MINOR[i] : CAMELOT_MAJOR[i];
}

/** Mezcla los canales en uno y lo reduce a ~11 kHz (basta para ritmo y notas, y es 4 veces menos trabajo). */
export function monoDown(channels, sampleRate, target = 11025) {
  const step = Math.max(1, Math.round(sampleRate / target));
  const len = Math.floor(channels[0].length / step);
  const out = new Float32Array(len);
  const n = channels.length;
  for (let i = 0; i < len; i += 1) {
    let s = 0;
    for (let c = 0; c < n; c += 1) { const ch = channels[c]; for (let k = 0; k < step; k += 1) s += ch[i * step + k]; }
    out[i] = s / (n * step);
  }
  return { samples: out, rate: sampleRate / step };
}

const middle = (x, rate, seconds) => {
  const len = Math.min(x.length, Math.round(seconds * rate));
  const start = Math.max(0, Math.floor((x.length - len) / 2));
  return x.subarray(start, start + len);
};

/** Volumen percibido aproximado (dB): RMS por bloques de 0,4 s tras quitar graves profundos, sin silencios ni pasajes muy bajos. */
export function loudnessDb(x, rate) {
  const block = Math.max(1, Math.round(rate * 0.4));
  const a = Math.exp((-2 * Math.PI * 60) / rate); // paso alto de un polo a 60 Hz
  let prevIn = 0; let prevOut = 0;
  const powers = [];
  for (let b = 0; b + block <= x.length; b += block) {
    let sum = 0;
    for (let i = b; i < b + block; i += 1) { const y = a * (prevOut + x[i] - prevIn); prevIn = x[i]; prevOut = y; sum += y * y; }
    powers.push(sum / block);
  }
  const db = (p) => 10 * Math.log10(p || 1e-12);
  const loud = powers.filter((p) => db(p) > -60);
  if (!loud.length) return -70;
  const mean = loud.reduce((s, p) => s + p, 0) / loud.length;
  const gated = loud.filter((p) => db(p) > db(mean) - 10); // como la norma EBU: fuera lo que queda 10 dB por debajo de la media
  return db(gated.reduce((s, p) => s + p, 0) / gated.length) + 3; // +3: escala parecida a LUFS en música
}

/** Ganancia para igualar al volumen de referencia, limitada (no se sube más de +6 dB). */
export const gainFor = (loudness) => Math.max(-15, Math.min(6, TARGET_DB - loudness));

/** Envolvente de ataques (golpes) a ~86 por segundo: aumentos de energía en graves y en todo el espectro. */
function onsets(x, rate) {
  const hop = 128; const win = 512;
  const lpA = Math.exp((-2 * Math.PI * 150) / rate);
  const low = new Float32Array(x.length);
  let lp = 0;
  for (let i = 0; i < x.length; i += 1) { lp = (1 - lpA) * x[i] + lpA * lp; low[i] = lp; }
  const frames = Math.max(0, Math.floor((x.length - win) / hop));
  const env = new Float32Array(frames);
  let prevL = 0; let prevF = 0;
  for (let f = 0; f < frames; f += 1) {
    let el = 0; let ef = 0;
    for (let i = f * hop; i < f * hop + win; i += 1) { el += low[i] * low[i]; ef += x[i] * x[i]; }
    const L = Math.log1p(1000 * el); const F = Math.log1p(1000 * ef);
    env[f] = Math.max(0, L - prevL) + 0.5 * Math.max(0, F - prevF);
    prevL = L; prevF = F;
  }
  // quita la tendencia (media local de ~0,5 s) para quedarse con los golpes
  const half = 21; const out = new Float32Array(frames);
  let acc = 0;
  for (let i = 0; i < Math.min(frames, half); i += 1) acc += env[i];
  for (let i = 0; i < frames; i += 1) {
    if (i + half < frames) acc += env[i + half];
    if (i - half - 1 >= 0) acc -= env[i - half - 1];
    const n = Math.min(frames, i + half + 1) - Math.max(0, i - half);
    out[i] = Math.max(0, env[i] - acc / n);
  }
  return { env: out, fps: rate / hop };
}

const prior = (bpm) => Math.exp(-0.5 * (Math.log2(bpm / 125) / 0.7) ** 2); // los tempos de baile rondan 120–130

/** Fuerza del pulso con periodo `p` (en tramas, decimal): mejor suma alineada probando todas las fases. */
function pulse(env, p) {
  let best = 0;
  const phases = Math.ceil(p);
  for (let ph = 0; ph < phases; ph += 1) {
    let s = 0; let n = 0;
    for (let t = ph; t < env.length; t += p) { s += env[Math.round(t)] ?? 0; n += 1; }
    if (n && s / n > best) best = s / n;
  }
  return best;
}

/** BPM (con un decimal) o 0 si no hay pulso claro. Rango 70–180. */
export function detectBpm(x, rate) {
  const { env, fps } = onsets(middle(x, rate, 60), rate);
  if (env.length < fps * 8) return 0;
  const minLag = Math.floor((fps * 60) / 180); const maxLag = Math.ceil((fps * 60) / 70);
  const ac = new Float32Array(maxLag * 2 + 2);
  for (let lag = 1; lag < ac.length; lag += 1) {
    let s = 0;
    for (let i = 0; i + lag < env.length; i += 1) s += env[i] * env[i + lag];
    ac[lag] = s / (env.length - lag);
  }
  let bestLag = 0; let bestScore = 0;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    const score = (ac[lag] + 0.5 * (ac[lag * 2] ?? 0) + 0.25 * (ac[Math.round(lag / 2)] ?? 0)) * prior((fps * 60) / lag);
    if (score > bestScore) { bestScore = score; bestLag = lag; }
  }
  if (!bestLag || bestScore <= 0) return 0;
  // Afinado: barrido fino alrededor del candidato (±3 %) por fuerza de pulso
  const coarse = (fps * 60) / bestLag;
  let bpm = coarse; let top = -1;
  for (let b = coarse * 0.97; b <= coarse * 1.03; b += 0.05) {
    const s = pulse(env, (fps * 60) / b);
    if (s > top) { top = s; bpm = b; }
  }
  const near = Math.round(bpm);
  return Math.abs(bpm - near) < 0.25 ? near : Math.round(bpm * 10) / 10; // la música electrónica suele ir a tempo entero
}

// Perfiles de Krumhansl-Kessler (peso de cada grado en una tonalidad mayor y menor)
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

/** Cromagrama medio: energía de cada una de las 12 notas (Goertzel sobre 4 octavas, de C2 a B5). */
export function chroma(x, rate) {
  const N = 4096;
  const seg = middle(x, rate, 90);
  const out = new Float64Array(12);
  const notes = [];
  for (let midi = 36; midi < 84; midi += 1) {
    const f = 440 * 2 ** ((midi - 69) / 12);
    if (f < rate / 2) notes.push({ pc: midi % 12, coeff: 2 * Math.cos((2 * Math.PI * f) / rate) });
  }
  const win = new Float32Array(N);
  for (let i = 0; i < N; i += 1) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
  const frame = new Float32Array(N);
  const local = new Float64Array(12);
  for (let start = 0; start + N <= seg.length; start += N) {
    for (let i = 0; i < N; i += 1) frame[i] = seg[start + i] * win[i];
    local.fill(0);
    for (const { pc, coeff } of notes) {
      let s1 = 0; let s2 = 0;
      for (let i = 0; i < N; i += 1) { const s0 = frame[i] + coeff * s1 - s2; s2 = s1; s1 = s0; }
      local[pc] += Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - coeff * s1 * s2));
    }
    const max = Math.max(...local);
    if (max > 0) for (let k = 0; k < 12; k += 1) out[k] += local[k] / max;
  }
  return Array.from(out);
}

function corr(a, b) {
  const ma = a.reduce((s, v) => s + v, 0) / a.length; const mb = b.reduce((s, v) => s + v, 0) / b.length;
  let num = 0; let da = 0; let db = 0;
  for (let i = 0; i < a.length; i += 1) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

/** Tonalidad más probable a partir del cromagrama: «Am», «F#»… ('' si no hay notas claras). */
export function toneFromChroma(c) {
  if (!c.some((v) => v > 0)) return '';
  let best = { r: -2, tone: '' };
  for (let k = 0; k < 12; k += 1) {
    const rot = c.map((_, i) => c[(i + k) % 12]);
    const maj = corr(rot, MAJOR); const min = corr(rot, MINOR);
    if (maj > best.r) best = { r: maj, tone: NOTES[k] };
    if (min > best.r) best = { r: min, tone: `${NOTES[k]}m` };
  }
  return best.r > 0.3 ? best.tone : '';
}

/** Todo junto. `channels`: Float32Array por canal a `sampleRate`. */
export function analyze(channels, sampleRate) {
  const { samples, rate } = monoDown(channels, sampleRate);
  const loudness = loudnessDb(samples, rate);
  return {
    loudness: Math.round(loudness * 10) / 10,
    gain: loudness <= -60 ? 0 : Math.round(gainFor(loudness) * 10) / 10, // casi silencio: nada que igualar
    bpm: detectBpm(samples, rate),
    tone: toneFromChroma(chroma(samples, rate)),
  };
}
