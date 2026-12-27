// Carpetas intermedias de una subida. Cada carpeta nueva es un mensaje en Telegram, que castiga las ráfagas con esperas largas:
// no se piden las que ya existen, las nuevas se espacian y, si aun así pide esperar, no se insiste hasta que toque.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const PACE = { max: 15, windowMs: 60_000 }; // carpetas nuevas por minuto

/** Varias subidas a la vez comparten la misma promesa por ruta. `listFolders` → rutas existentes (opcional). */
export function createFolderEnsurer(createFolder, { listFolders = null, wait = sleep, now = Date.now, pace = PACE } = {}) {
  const pending = new Map();
  let known = null;       // promesa con las rutas que ya existen
  let created = [];       // momentos de las últimas creaciones
  let turn = Promise.resolve();
  let blockedUntil = 0;   // Telegram pidió esperar
  const checkBlocked = () => {
    const left = blockedUntil - now();
    if (left > 0) throw Object.assign(new Error('Telegram pide esperar'), { status: 429, retryAfter: Math.ceil(left / 1000) });
  };

  /** Turno para crear: de una en una y sin pasar del ritmo máximo. */
  const paced = (fn) => {
    const mine = turn.then(async () => {
      checkBlocked();
      created = created.filter((t) => now() - t < pace.windowMs);
      if (created.length >= pace.max) await wait(created[created.length - pace.max] + pace.windowMs - now());
      const result = await fn();
      created.push(now());
      return result;
    });
    turn = mine.catch(() => {});
    return mine;
  };

  const make = (parent, name) => {
    const key = `${parent}\u0000${name}`;
    if (pending.has(key)) return pending.get(key);
    const promise = paced(() => createFolder(parent, name)).catch((e) => {
      if (e.status === 409) return;
      pending.delete(key);
      if (e.status === 429 && e.retryAfter > 0) {
        blockedUntil = Math.max(blockedUntil, now() + e.retryAfter * 1000);
        e.onlyJob = true; // solo esperan los archivos de carpetas por crear
      }
      throw e;
    });
    pending.set(key, promise);
    return promise;
  };

  return {
    async ensure(base, rel) {
      const dirs = rel.split('/').slice(0, -1);
      if (dirs.length && listFolders) known ??= Promise.resolve(listFolders()).then((l) => new Set(l), () => new Set());
      const existing = dirs.length && known ? await known : new Set();
      let parent = base;
      for (const dir of dirs) {
        const path = parent === '/' ? `/${dir}` : `${parent}/${dir}`;
        if (!existing.has(path)) await make(parent, dir);
        parent = path;
      }
      return parent;
    },
    clear: () => { pending.clear(); known = null; },
  };
}
