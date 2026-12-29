import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config/index.js';
import { readTags } from './tags.js';
import { shrinkCover } from './cover.js';
import { hasNoCover } from './thumbnails.js';
import { freeBytes, LOW } from '../utils/disk.js';

const BATCH = 60;
const CONCURRENCY = 3;
const MAX_FAILURES = 5;   // fallos seguidos (de canciones distintas) que pausan la lectura: Telegram no responde
const MAX_ATTEMPTS = 3;   // fallos de UNA canción antes de apartarla para que no bloquee a las demás
const RETRY_MS = [30_000, 2 * 60_000, 10 * 60_000, 30 * 60_000]; // reintento automático tras una pausa

/** Lee en segundo plano las etiquetas de los audios nuevos y las guarda en el índice. */
export class Tagger {
  constructor({ tg, files, retryDelays = RETRY_MS }) {
    Object.assign(this, { tg, files, retryDelays });
    this.running = false;
    this.promise = Promise.resolve();
    this.dirty = false;       // llegó trabajo nuevo mientras se leía
    this.attempts = new Map(); // id → fallos de esa canción
    this.retries = 0;
    this.timer = null;
  }

  state() { return { running: this.running, pending: this.files.countUntagged(), retryAt: this.retryAt ?? null }; }

  /** Lee lo pendiente. `retrySkipped` (al sincronizar) da otra oportunidad a las canciones apartadas por fallar varias veces. */
  kick({ retrySkipped = false } = {}) {
    if (retrySkipped) this.attempts.clear();
    this.dirty = true;
    if (!this.running) {
      this.#cancelRetry();
      this.running = true;
      this.promise = this.#run().finally(() => { this.running = false; });
    }
    return this.promise;
  }

  /** Cancela el reintento programado (al cerrar el servidor). */
  stop() { this.#cancelRetry(); }

  async #run() {
    // Se repite mientras lleguen canciones nuevas durante la lectura: antes, una subida que terminaba justo cuando el lector
    // acababa su última tanda se quedaba sin leer (y fuera de la biblioteca) hasta la siguiente subida o sincronización.
    let outcome;
    do {
      this.dirty = false;
      outcome = await this.#loop();
    } while (outcome === 'done' && this.dirty);
    if (outcome === 'paused') this.#scheduleRetry(); else this.retries = 0;
  }

  #scheduleRetry() {
    if (this.timer || !this.retryDelays.length) return;
    const delay = this.retryDelays[Math.min(this.retries, this.retryDelays.length - 1)];
    this.retries += 1;
    this.retryAt = Date.now() + delay;
    console.warn(`[tags] se pausa la lectura de etiquetas; se reintentará en ${Math.round(delay / 1000)} s`);
    this.timer = setTimeout(() => {
      this.timer = null; this.retryAt = null;
      try { this.kick().catch(() => {}); } catch { /* índice cerrado */ }
    }, delay);
    this.timer.unref?.();
  }

  #cancelRetry() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null; this.retryAt = null;
  }

  /** Canciones pendientes, sin las que ya han fallado varias veces (no deben tapar a las demás, que van por orden). */
  #pending() {
    const skipped = [...this.attempts.values()].filter((n) => n >= MAX_ATTEMPTS).length;
    return this.files.untagged(BATCH + skipped).filter((r) => (this.attempts.get(r.id) ?? 0) < MAX_ATTEMPTS).slice(0, BATCH);
  }

  /**
   * Vuelve a leer etiquetas y carátula de estas canciones sin ocultarlas: mientras tanto conservan los datos
   * anteriores (la biblioteca solo muestra canciones con `tagged = 1`). Se detiene tras varios fallos seguidos.
   */
  async reread(rows, onEach) {
    const queue = [...rows];
    let failures = 0;
    const worker = async () => {
      for (let row = queue.shift(); row; row = queue.shift()) {
        if (failures >= MAX_FAILURES) return;
        failures = (await this.#one(row)) ? 0 : failures + 1;
        onEach?.();
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    if (failures >= MAX_FAILURES) throw new Error('Telegram no responde; inténtalo de nuevo más tarde');
  }

  /** 'done' si no queda nada que leer (salvo canciones apartadas); 'paused' si Telegram falla y hay que reintentar. */
  async #loop() {
    let failures = 0;
    for (;;) {
      const rows = this.#pending();
      if (!rows.length) return 'done';
      let progressed = false;
      const queue = [...rows];
      const worker = async () => {
        for (let row = queue.shift(); row; row = queue.shift()) {
          if (failures >= MAX_FAILURES) return;
          if (await this.#one(row)) { progressed = true; failures = 0; this.attempts.delete(row.id); } else {
            failures += 1;
            this.attempts.set(row.id, (this.attempts.get(row.id) ?? 0) + 1);
          }
        }
      };
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
      if (failures >= MAX_FAILURES || !progressed) return 'paused';
    }
  }

  /** true si el archivo quedó resuelto (con o sin etiquetas); false ante un fallo transitorio de red. */
  async #one(row) {
    try {
      const message = await this.tg.getMessage(row.id);
      const { tags, cover, duration } = await readTags(this.tg, message, row.name);
      const small = cover ? await shrinkCover(cover) : null;
      const keep = small && !(await hasNoCover(row.id)); // si el usuario quitó la carátula, no se vuelve a poner
      if (keep && freeBytes() > LOW) await fs.writeFile(path.join(config.thumbsDir, `${row.id}.jpg`), small).catch(() => {});
      this.files.setTags(row.id, tags, { cover: Boolean(keep), duration });
      return true;
    } catch (err) {
      if (err?.status === 404) { this.files.setTags(row.id, null); return true; } // borrado en Telegram
      console.warn(`[tags] ${row.name}: ${err.message}`);
      return false;
    }
  }
}
