import { config } from '../config/index.js';
import { notify } from '../core/notify.js';

const INTERVAL = 60_000;
const CHAT_EVERY = 10; // el estado del grupo se mira cada 10 comprobaciones

/** Vigila la conexión con Telegram; avisa (log + webhook opcional) al caerse y al recuperarse. */
export class Health {
  constructor({ tg, webhook = config.health.webhook }) {
    Object.assign(this, { tg, webhook });
    this.state = { ok: true, since: Date.now(), reason: '' };
    this.timer = null;
    this.checks = 0;
    this.chatReason = '';
  }

  start() {
    this.check();
    this.timer = setInterval(() => this.check(), INTERVAL);
    this.timer.unref();
  }

  async check() {
    let ok = true;
    let reason = '';
    try {
      await this.tg.ping();
      if (this.checks % CHAT_EVERY === 0) {
        try { this.chatReason = (await this.tg.chatProblem?.()) ?? ''; } catch { /* se mirará en la siguiente */ }
      }
      this.checks += 1;
      if (this.chatReason) { ok = false; reason = this.chatReason; }
    } catch (err) {
      ok = false;
      reason = /AUTH_KEY|SESSION_REVOKED|SESSION_EXPIRED|USER_DEACTIVATED/.test(err?.errorMessage || err?.message || '')
        ? 'La sesión de Telegram ha caducado. Ejecuta "npm run login" en el servidor.'
        : 'No hay conexión con Telegram.';
    }
    if (ok !== this.state.ok) {
      this.state = { ok, since: Date.now(), reason };
      console[ok ? 'log' : 'error'](`[salud] ${ok ? 'Telegram vuelve a responder' : reason}`);
      notify(ok ? 'Telegram Drive: Telegram vuelve a responder.' : `Telegram Drive: ${reason}`, { webhook: this.webhook });
    } else if (!ok) this.state.reason = reason;
    return this.state;
  }
}
