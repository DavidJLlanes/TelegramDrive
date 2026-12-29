// Cola de subidas: concurrencia limitada, reintentos y pausas. Sin DOM ni red: recibe `run(job, onProgress)`.
// Pensada para decenas de miles de archivos: ninguna operación por archivo recorre la lista entera.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DOWN_WAITS = [10_000, 30_000, 60_000, 120_000]; // servidor caído o sin internet

/** ¿Merece la pena reintentar? Cortes de red y errores del servidor sí; rechazos (4xx) y cancelaciones no. */
export const isRetryable = (err) => {
  if (err?.message === 'Subida cancelada') return false;
  return err?.status === 0 || err?.status >= 500 || err?.status === 429 || err?.status === 408; // 429 sin plazo: límite de Nginx, pasajero
};

/** Espera que pide Telegram, en ms (0 si el error no es de ese tipo). Un segundo de margen. */
export const floodMs = (err) => (err?.status === 429 && err.retryAfter > 0 ? (err.retryAfter + 1) * 1000 : 0);

export class UploadQueue {
  /** `isDown()`: tras un fallo, dice si el problema es general (sin conexión, sesión caducada…) y no de ese archivo. */
  constructor({ run, concurrency = 3, retries = 2, wait = (n) => sleep(1500 * n), isDown = async () => false, downWaits = DOWN_WAITS, onChange = () => {}, onIdle = () => {} }) {
    Object.assign(this, { run, concurrency, retries, wait, isDown, downWaits, onChange, onIdle });
    this.active = 0;
    this.pausedUntil = 0; // nadie sale hasta entonces
    this.pauseReason = null; // 'telegram' | 'down' | 'disk'
    this.downs = 0;
    this.timer = null;
    this.#clear();
  }

  #clear() {
    this.jobs = [];
    this.counts = { queued: 0, running: 0, done: 0, error: 0, skipped: 0 };
    this.bytesDone = 0;
    this.runningJobs = new Set();
    this.failedJobs = new Set();
    this.ready = []; this.head = 0; // por salir, en orden (la cabeza avanza: no se desplaza el array)
    this.held = []; this.heldUntil = Infinity; // esperan a que se pueda crear su carpeta
  }

  #set(job, status) {
    if (job.status) this.counts[job.status] -= 1;
    this.counts[status] += 1;
    job.status = status;
    if (status === 'running') this.runningJobs.add(job); else this.runningJobs.delete(job);
    if (status === 'error') this.failedJobs.add(job); else this.failedJobs.delete(job);
  }

  #enqueue(job) { this.#set(job, 'queued'); this.ready.push(job); }

  /** Añade trabajos { file, rel, base }; devuelve los creados. */
  add(items) {
    const created = items.map((item) => ({ ...item, status: null, progress: 0, attempt: 0, error: null, result: null }));
    for (const job of created) { this.jobs.push(job); this.#enqueue(job); }
    this.onChange(created);
    this.#pump();
    return created;
  }

  get running() { return this.active > 0 || this.counts.queued > 0; }
  /** Los próximos `n` por salir. */
  upcoming(n) { return this.ready.slice(this.head, this.head + n); }

  summary() {
    const c = this.counts;
    return { total: this.jobs.length, done: c.done, failed: c.error, skipped: c.skipped, pending: c.queued + c.running, failures: [...this.failedJobs] };
  }

  /** Pone los fallidos otra vez en cola. */
  retryFailed() {
    const failed = [...this.failedJobs];
    failed.forEach((j) => { Object.assign(j, { error: null, progress: 0, attempt: 0 }); this.#enqueue(j); });
    this.onChange(failed);
    this.#pump();
    return failed.length;
  }

  /** Reintenta un trabajo fallido; `file` permite cambiarlo (p. ej. con otro nombre). */
  retry(job, file = job.file) {
    if (job.status !== 'error') return false;
    Object.assign(job, { file, error: null, progress: 0, attempt: 0 });
    this.#enqueue(job);
    this.onChange([job]);
    this.#pump();
    return true;
  }

  /** Descarta fallidos (uno o todos): dejan de contar como error. */
  skip(job = null) {
    const list = job ? [job] : [...this.failedJobs];
    list.forEach((j) => { if (j.status === 'error') this.#set(j, 'skipped'); });
    this.onChange(list);
    if (!this.running) this.onIdle(this.summary());
    return list.length;
  }

  /** Vacía lo ya terminado para empezar de cero. */
  reset() { if (!this.running) this.#clear(); }

  /** Olvida la pausa y prueba ya (al volver la conexión, por ejemplo). */
  resume() { if (this.pauseReason === 'telegram') return; this.pausedUntil = 0; this.#pump(); }

  #next(now) {
    if (now >= this.heldUntil) {
      const due = this.held.filter((j) => j.waitUntil <= now);
      this.held = this.held.filter((j) => j.waitUntil > now);
      this.heldUntil = this.held.reduce((m, j) => Math.min(m, j.waitUntil), Infinity);
      for (const j of due) this.ready.push(j);
    }
    if (this.head >= this.ready.length) return null;
    const job = this.ready[this.head]; this.head += 1;
    if (this.head > 5000) { this.ready = this.ready.slice(this.head); this.head = 0; }
    return job;
  }

  #pump() {
    while (this.active < this.concurrency) {
      const now = Date.now();
      const job = now < this.pausedUntil ? null : this.#next(now);
      if (!job) { this.#wakeLater(now); break; }
      if (now >= this.pausedUntil) this.pauseReason = null;
      this.#set(job, 'running'); job.waitUntil = 0;
      this.active += 1;
      this.#execute(job).finally(() => {
        this.active -= 1;
        this.#pump();
        if (!this.running) this.onIdle(this.summary());
      });
    }
  }

  #wakeLater(now) {
    clearTimeout(this.timer);
    if (!this.counts.queued) return;
    const at = Math.max(this.pausedUntil, this.head < this.ready.length ? 0 : this.heldUntil);
    if (Number.isFinite(at)) this.timer = setTimeout(() => this.#pump(), Math.max(0, at - now) + 20);
  }

  /** El trabajo vuelve a la cola sin gastar reintentos y nadie sale hasta que pase la pausa. */
  #pauseAll(job, ms, reason) {
    Object.assign(job, { progress: 0, attempt: 0, retrying: false });
    this.#enqueue(job);
    this.pausedUntil = Math.max(this.pausedUntil, Date.now() + ms);
    this.pauseReason = reason;
    this.onChange([job]);
  }

  /** Límite solo de crear carpetas: espera este trabajo; los que van a carpetas ya creadas siguen subiendo. */
  #holdJob(job, ms) {
    Object.assign(job, { progress: 0, retrying: false, waitUntil: Date.now() + ms });
    this.#set(job, 'queued');
    this.held.push(job);
    this.heldUntil = Math.min(this.heldUntil, job.waitUntil);
    this.onChange([job]);
  }

  async #execute(job) {
    this.onChange([job]);
    for (;;) {
      try {
        job.result = await this.run(job, (p) => { job.progress = p; this.onChange([job]); });
        this.#set(job, 'done'); job.progress = 1; this.downs = 0;
        this.bytesDone += job.file?.size || 0;
        break;
      } catch (err) {
        const ms = floodMs(err);
        if (ms) { if (err.onlyJob) this.#holdJob(job, ms); else this.#pauseAll(job, ms, 'telegram'); return; }
        const disk = err?.status === 507;
        if (disk || ((isRetryable(err) || err?.status === 401) && await this.isDown().catch(() => true))) {
          this.#pauseAll(job, disk ? 300_000 : this.downWaits[Math.min(this.downs, this.downWaits.length - 1)], disk ? 'disk' : 'down');
          this.downs += 1;
          return;
        }
        job.attempt += 1;
        if (!isRetryable(err) || job.attempt > this.retries) { this.#set(job, 'error'); job.error = err; break; }
        job.retrying = true; job.progress = 0;
        this.onChange([job]);
        await this.wait(job.attempt);
        job.retrying = false;
      }
    }
    this.onChange([job]);
  }
}
