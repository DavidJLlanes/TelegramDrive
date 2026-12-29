// Cola de subidas: concurrencia limitada y reintentos con espera creciente. Sin DOM ni red: recibe `run(job, onProgress)`.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** ¿Merece la pena reintentar? Cortes de red y errores del servidor sí; rechazos (4xx) y cancelaciones no. */
export const isRetryable = (err) => {
  if (err?.message === 'Subida cancelada') return false;
  return err?.status === 0 || err?.status >= 500 || err?.status === 429 || err?.status === 408; // 429 sin plazo: límite de Nginx, pasajero
};

/** Espera que pide Telegram, en ms (0 si el error no es de ese tipo). Un segundo de margen. */
export const floodMs = (err) => (err?.status === 429 && err.retryAfter > 0 ? (err.retryAfter + 1) * 1000 : 0);

export class UploadQueue {
  constructor({ run, concurrency = 3, retries = 2, wait = (n) => sleep(1500 * n), onChange = () => {}, onIdle = () => {} }) {
    Object.assign(this, { run, concurrency, retries, wait, onChange, onIdle });
    this.jobs = [];
    this.active = 0;
    this.pausedUntil = 0; // Telegram pidió esperar: nadie sale hasta entonces
    this.timer = null;
  }

  /** Añade trabajos { file, rel, base }; devuelve los creados. */
  add(items) {
    const created = items.map((item) => ({ ...item, status: 'queued', progress: 0, attempt: 0, error: null, result: null }));
    this.jobs.push(...created);
    this.onChange(created);
    this.#pump();
    return created;
  }

  get running() { return this.active > 0 || this.jobs.some((j) => j.status === 'queued'); }

  summary() {
    const count = (s) => this.jobs.filter((j) => j.status === s).length;
    return { total: this.jobs.length, done: count('done'), failed: count('error'), skipped: count('skipped'), pending: count('queued') + count('running'), failures: this.jobs.filter((j) => j.status === 'error') };
  }

  /** Pone los fallidos otra vez en cola. */
  retryFailed() {
    const failed = this.jobs.filter((j) => j.status === 'error');
    failed.forEach((j) => Object.assign(j, { status: 'queued', error: null, progress: 0, attempt: 0 }));
    this.onChange(failed);
    this.#pump();
    return failed.length;
  }

  /** Reintenta un trabajo fallido; `file` permite cambiarlo (p. ej. con otro nombre). */
  retry(job, file = job.file) {
    if (job.status !== 'error') return false;
    Object.assign(job, { file, status: 'queued', error: null, progress: 0, attempt: 0 });
    this.onChange([job]);
    this.#pump();
    return true;
  }

  /** Descarta fallidos (uno o todos): dejan de contar como error. */
  skip(job = null) {
    const list = job ? [job] : this.jobs.filter((j) => j.status === 'error');
    list.forEach((j) => { if (j.status === 'error') j.status = 'skipped'; });
    this.onChange(list);
    if (!this.running) this.onIdle(this.summary());
    return list.length;
  }

  /** Vacía lo ya terminado para empezar de cero. */
  reset() { if (!this.running) this.jobs = []; }

  #pump() {
    while (this.active < this.concurrency) {
      const now = Date.now();
      const job = now < this.pausedUntil ? null : this.jobs.find((j) => j.status === 'queued' && !(j.waitUntil > now));
      if (!job) { this.#wakeLater(now); break; }
      job.status = 'running'; job.waitUntil = 0;
      this.active += 1;
      this.#execute(job).finally(() => {
        this.active -= 1;
        this.#pump();
        if (!this.running) this.onIdle(this.summary());
      });
    }
  }

  /** Si solo quedan trabajos en espera, vuelve a arrancar cuando le toque al primero. */
  #wakeLater(now) {
    clearTimeout(this.timer);
    const times = this.jobs.filter((j) => j.status === 'queued').map((j) => Math.max(j.waitUntil || 0, this.pausedUntil));
    if (times.length) this.timer = setTimeout(() => this.#pump(), Math.max(0, times.reduce((a, b) => Math.min(a, b)) - now) + 20);
  }

  /** Telegram pide esperar: el trabajo vuelve a la cola sin gastar reintentos. Si el límite es solo de crear carpetas
   *  (`err.onlyJob`), los archivos que van a carpetas ya creadas siguen subiendo; si es de enviar archivos, se para todo. */
  #hold(job, err, ms) {
    const until = Date.now() + ms;
    Object.assign(job, { status: 'queued', progress: 0, retrying: false, waitUntil: until });
    if (err.onlyJob) { this.onChange([job]); return; }
    this.pausedUntil = Math.max(this.pausedUntil, until);
    const queued = this.jobs.filter((j) => j.status === 'queued');
    queued.forEach((j) => { j.waitUntil = Math.max(j.waitUntil || 0, this.pausedUntil); });
    this.onChange(queued);
  }

  async #execute(job) {
    this.onChange([job]);
    for (;;) {
      try {
        job.result = await this.run(job, (p) => { job.progress = p; this.onChange([job]); });
        job.status = 'done'; job.progress = 1;
        break;
      } catch (err) {
        const ms = floodMs(err);
        if (ms) { this.#hold(job, err, ms); return; }
        job.attempt += 1;
        if (!isRetryable(err) || job.attempt > this.retries) { job.status = 'error'; job.error = err; break; }
        job.retrying = true; job.progress = 0;
        this.onChange([job]);
        await this.wait(job.attempt);
        job.retrying = false;
      }
    }
    this.onChange([job]);
  }
}
