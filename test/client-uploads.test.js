import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UploadQueue, isRetryable } from '../public/js/features/uploads/queue.js';
import { createFolderEnsurer } from '../public/js/features/uploads/folders.js';
import { fitName, fitRel } from '../public/js/features/uploads/names.js';
import { validateName } from '../server/utils/paths.js';
import { retryDelay } from '../public/js/core/retry-delay.js';
import { walkEntries } from '../public/js/features/uploads/scan.js';
import { checkInBatches } from '../public/js/features/uploads/check.js';

const err = (status, message = 'x') => Object.assign(new Error(message), { status });
const idle = (q) => new Promise((resolve) => { q.onIdle = resolve; });
const mk = (n) => Array.from({ length: n }, (_, i) => ({ file: { name: `f${i}`, size: 1 }, rel: '', base: '/' }));

test('respeta la concurrencia máxima', async () => {
  let now = 0; let peak = 0;
  const q = new UploadQueue({ concurrency: 3, wait: async () => {}, run: async () => { now += 1; peak = Math.max(peak, now); await new Promise((r) => setTimeout(r, 5)); now -= 1; return { size: 1 }; } });
  const done = idle(q); q.add(mk(10));
  const s = await done;
  assert.equal(peak, 3);
  assert.deepEqual([s.done, s.failed, s.pending], [10, 0, 0]);
});

test('reintenta cortes de red y errores 5xx, pero no rechazos 4xx', async () => {
  const tries = {};
  const q = new UploadQueue({ retries: 2, wait: async () => {}, run: async (job) => {
    tries[job.file.name] = (tries[job.file.name] ?? 0) + 1;
    if (job.file.name === 'f0' && tries.f0 < 3) throw err(0);
    if (job.file.name === 'f1') throw err(413, 'Demasiado grande');
    if (job.file.name === 'f2') throw err(503);
    return { size: 1 };
  } });
  const done = idle(q); q.add(mk(3));
  const s = await done;
  assert.deepEqual(tries, { f0: 3, f1: 1, f2: 3 });
  assert.equal(s.done, 1);
  assert.deepEqual(s.failures.map((j) => j.file.name).sort(), ['f1', 'f2']);
});

test('retryFailed vuelve a encolar solo los fallidos', async () => {
  let fail = true;
  const q = new UploadQueue({ retries: 0, wait: async () => {}, run: async () => { if (fail) throw err(500); return { size: 1 }; } });
  let done = idle(q); q.add(mk(2));
  assert.equal((await done).failed, 2);
  fail = false; done = idle(q);
  assert.equal(q.retryFailed(), 2);
  const s = await done;
  assert.deepEqual([s.done, s.failed], [2, 0]);
});

test('isRetryable', () => {
  assert.equal(isRetryable(err(0)), true);
  assert.equal(isRetryable(err(0, 'Subida cancelada')), false);
  assert.equal(isRetryable(err(409)), false);
});

test('las carpetas intermedias se crean una sola vez aunque haya subidas en paralelo', async () => {
  const calls = [];
  const f = createFolderEnsurer(async (parent, name) => { calls.push(`${parent}|${name}`); await new Promise((r) => setTimeout(r, 5)); if (name === 'ya') throw err(409); });
  const paths = await Promise.all(['A/B/x.txt', 'A/B/y.txt', 'A/z.txt', 'ya/q.txt'].map((r) => f.ensure('/', r)));
  assert.deepEqual(paths, ['/A/B', '/A/B', '/A', '/ya']);
  assert.deepEqual(calls.sort(), ['/A|B', '/|A', '/|ya']);
});

test('un fallido se puede reintentar con otro nombre o ignorar', async () => {
  const seen = [];
  let idle = null;
  const q = new UploadQueue({
    run: async (job) => { seen.push(job.file.name); if (job.file.name.includes('?')) { const e = new Error('Nombre no válido'); e.status = 400; throw e; } return {}; },
    wait: () => Promise.resolve(), onIdle: (s) => { idle = s; },
  });
  const [bad, other] = q.add([{ file: { name: 'mal?.png' } }, { file: { name: 'otro?.png' } }]);
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual([bad.status, other.status], ['error', 'error']);
  assert.equal(idle.failed, 2);
  assert.ok(q.retry(bad, { name: 'bien.png' }));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(bad.status, 'done');
  assert.equal(seen.at(-1), 'bien.png');
  assert.equal(q.skip(), 1, 'ignorar fallidos');
  assert.equal(other.status, 'skipped');
  assert.deepEqual([idle.done, idle.failed, idle.skipped], [1, 0, 1]);
  assert.equal(q.retry(bad), false, 'solo se reintentan los fallidos');
});

const fileEntry = (name, { fails = 0, size = 5 } = {}) => {
  let left = fails;
  return { name, isFile: true, isDirectory: false, file: (ok, bad) => { if (left > 0) { left -= 1; bad(Object.assign(new Error('x'), { name: 'NotFoundError' })); } else ok({ name, size }); } };
};
const dirEntry = (name, children, fails = false) => ({ name, isFile: false, isDirectory: true, createReader: () => {
  const lots = [children.slice(0, 2), children.slice(2), []].filter((l, i) => l.length || i === 2);
  return { readEntries: (ok, bad) => (fails ? bad(Object.assign(new Error('x'), { name: 'NotReadableError' })) : ok(lots.shift())) };
} });

test('arrastrar carpetas: lo ilegible se apunta y el resto se lee', async () => {
  const r = await walkEntries([
    dirEntry('A', [fileEntry('1.mp3'), fileEntry('mala.mp3', { fails: 99 }), fileEntry('3.mp3', { fails: 1 }), fileEntry('Thumbs.db')]),
    dirEntry('B', [], true),
    dirEntry('C', [dirEntry('CD1', [fileEntry('x.mp3')])]),
  ], [0, 0]);
  assert.deepEqual(r.entries.map((e) => e.rel), ['A/1.mp3', 'A/3.mp3', 'C/CD1/x.mp3']);
  assert.deepEqual(r.failed, [{ rel: 'A/mala.mp3', folder: false, reason: 'NotFoundError' }, { rel: 'B', folder: true, reason: 'NotReadableError' }]);
});

test('la comprobación de repetidos va por tandas que caben en el servidor y conserva los índices', async () => {
  const entries = Array.from({ length: 3000 }, (_, i) => ({ file: { name: `Canción ñ ${i} ${'á'.repeat(60)}.mp3`, size: i }, rel: `Disco/${i}.mp3` }));
  const sizes = [];
  const r = await checkInBatches('/', entries, async (_path, body) => {
    sizes.push(Buffer.byteLength(JSON.stringify(body)));
    return { same: body.items.flatMap((it, i) => (it.size === 0 || it.size === 2999 ? [i] : [])), differs: body.items.flatMap((it, i) => (it.size === 1500 ? [i] : [])) };
  });
  assert.ok(sizes.length > 1 && Math.max(...sizes) < 256 * 1024);
  assert.deepEqual(r, { same: [0, 2999], differs: [1500] });
});

const flood = (seconds, extra = {}) => Object.assign(err(429, 'espera'), { retryAfter: seconds, ...extra });

test('espera de Telegram al enviar: se para toda la cola y sigue sola, sin fallos ni reintentos gastados', async () => {
  const calls = [];
  let first = true;
  const q = new UploadQueue({ concurrency: 1, retries: 0, run: async (job) => {
    calls.push([job.file.name, Date.now()]);
    if (first) { first = false; throw flood(0.1); }
    return { size: 1 };
  } });
  const done = idle(q); q.add(mk(3));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(calls.length, 1);
  assert.ok(q.running && q.jobs.every((j) => j.status === 'queued') && q.pausedUntil > Date.now() && q.pauseReason === 'telegram');
  const s = await done;
  assert.deepEqual([s.done, s.failed], [3, 0]);
  assert.ok(calls[1][1] - calls[0][1] >= 1000);
});

test('espera al crear carpetas: los archivos de carpetas ya creadas siguen subiendo', async () => {
  const order = []; let blocked = true;
  const q = new UploadQueue({ concurrency: 1, run: async (job) => {
    if (job.file.name === 'f0' && blocked) { blocked = false; throw flood(0.1, { onlyJob: true }); }
    order.push(job.file.name); return { size: 1 };
  } });
  const done = idle(q); q.add(mk(3));
  assert.equal((await done).done, 3);
  assert.deepEqual(order, ['f1', 'f2', 'f0']);
});

test('carpetas: no pide las que existen, espacia las nuevas y no insiste durante una espera', async () => {
  let t = 0; const waits = []; const made = []; let block = false;
  const f = createFolderEnsurer(async (parent, name) => { made.push(`${parent}|${name}`); if (block) throw flood(960); }, {
    listFolders: async () => ['/Ya', '/Ya/CD1'], now: () => t, wait: async (ms) => { waits.push(ms); t += ms; }, pace: { max: 2, windowMs: 60_000 },
  });
  assert.equal(await f.ensure('/', 'Ya/CD1/a.mp3'), '/Ya/CD1');
  assert.deepEqual(made, []);
  await Promise.all(['A', 'B', 'C'].map((d) => f.ensure('/', `${d}/x.mp3`)));
  assert.deepEqual([made.length, waits], [3, [60_000]]);
  block = true; t += 120_000;
  const r = await Promise.allSettled(['D', 'E'].map((d) => f.ensure('/', `${d}/x.mp3`)));
  assert.ok(r.every((x) => x.reason.onlyJob && x.reason.retryAfter === 960));
  assert.equal(made.length, 4); // la segunda ni se pide
  block = false; t += 961_000;
  assert.equal(await f.ensure('/', 'E/x.mp3'), '/E');
});

test('carpeta que no carga: se reintenta si es red o servidor, no si el servidor la rechaza', () => {
  assert.deepEqual([0, 1, 9].map((n) => retryDelay(new TypeError('Failed to fetch'), n)), [2000, 5000, 30_000]);
  assert.equal(retryDelay(err(502), 0), 2000);
  assert.equal(retryDelay(err(404), 0), null);
});

test('sin conexión: la cola espera y no da por fallido ningún archivo', async () => {
  let down = true; let calls = 0;
  const q = new UploadQueue({ concurrency: 3, retries: 0, downWaits: [40], isDown: async () => down, run: async () => { calls += 1; if (down) throw err(0); return { size: 1 }; } });
  const done = idle(q); q.add(mk(50));
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(q.counts.error, 0); assert.ok(calls < 20, `${calls} intentos durante el corte`); assert.equal(q.pauseReason, 'down');
  down = false;
  assert.deepEqual((({ done: d, failed }) => [d, failed])(await done), [50, 0]);
});

test('un archivo malo falla solo; con el servidor sin espacio se espera', async () => {
  const q = new UploadQueue({ retries: 1, wait: async () => {}, isDown: async () => false, run: async (j) => { if (j.file.name === 'f1') throw err(500); return {}; } });
  const done = idle(q); q.add(mk(4)); const s = await done;
  assert.deepEqual([s.done, s.failed], [3, 1]);
  const full = new UploadQueue({ run: async () => { throw err(507); } }); full.add(mk(2));
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual([full.pauseReason, full.counts.error, full.counts.queued], ['disk', 0, 2]); clearTimeout(full.timer);
});

test('150.000 archivos en la cola: rápido y sin desbordar', async () => {
  const q = new UploadQueue({ run: async () => ({}) }); const done = idle(q); const t = performance.now();
  q.add(mk(150_000)); assert.equal((await done).done, 150_000);
  assert.ok(performance.now() - t < 5000);
});

test('nombres largos o raros: se ajustan a lo que admite el servidor, siempre igual y sin confundirse', () => {
  const long = `${'Artista muy largo '.repeat(10)}`;
  const a = fitName(`${long}A.mp3`); const b = fitName(`${long}B.mp3`);
  assert.ok(a.length <= 120 && a.endsWith('.mp3') && a !== b && a === fitName(`${long}A.mp3`));
  assert.equal(fitName('Cancio\u0301n.mp3'), 'Canci\u00f3n.mp3');
  assert.equal(fitRel(''), '');
  assert.equal(fitRel(`Disco/${'x'.repeat(200)}/01.mp3`).split('/').length, 3);
  for (const n of [a, b, fitName('\u200b'), fitName('😀'.repeat(100)), fitName('normal.mp3')]) assert.equal(validateName(n), n);
});
