import { h, fill } from '../../core/dom.js';
import { leave } from '../../core/motion.js';
import { icon } from '../../core/icons.js';
import { formatBytes } from '../../core/format.js';

const MAX_FAILED = 30; const NEXT = 4; const EVERY = 200;
const clock = (ms) => new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const num = (n) => n.toLocaleString('es-ES');

export function pauseText(queue) {
  if (!(queue.pausedUntil > Date.now())) return '';
  const at = clock(queue.pausedUntil);
  if (queue.pauseReason === 'telegram') return `Telegram pide esperar: sigue sola a las ${at}`;
  if (queue.pauseReason === 'disk') return `El servidor se ha quedado sin espacio: se vuelve a probar a las ${at}`;
  return `Sin conexión con el servidor: se vuelve a probar a las ${at}`;
}

/**
 * Panel flotante de subidas. `controller`: { queue(), retryFailed(), retry(job), rename(job), skip(job?) }.
 * Con miles de archivos solo pinta lo útil: fallidos, los que están subiendo y los siguientes. Se puede cerrar siempre: las
 * subidas siguen y el panel vuelve si alguna falla.
 */
export function createPanel(controller) {
  let root = null; let list = null; let foot = null; let count = null; let note = null; let total = null;
  let closeTimer = null; let paintTimer = null;
  let dismissed = false; let seenFailed = 0;
  const rows = new Map(); // trabajo → fila

  const ensure = () => {
    if (root) return;
    list = h('div', { class: 'upload-list' });
    foot = h('div', { class: 'upload-foot' });
    count = h('span', { class: 'upload-count' });
    note = h('p', { class: 'upload-note', role: 'status', hidden: true });
    total = h('i');
    root = h('aside', { class: 'upload-panel', 'aria-label': 'Subidas' },
      h('div', { class: 'upload-head' }, h('span', {}, 'Subidas'), count,
        h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-label': 'Cerrar', title: 'Cerrar (las subidas siguen)', onclick: () => close(true) }, icon('close'))),
      h('div', { class: 'progress upload-total' }, total), note, list, foot);
    document.body.append(root);
  };
  function close(byUser = false) {
    clearTimeout(closeTimer);
    if (byUser && controller.queue().running) { dismissed = true; seenFailed = controller.queue().counts.error; }
    if (root) leave(root);
    root = null; rows.clear();
  }

  const label = (job) => {
    if (job.status === 'error') return job.error?.message ?? 'Error';
    if (job.retrying) return `Reintentando (${job.attempt})…`;
    if (job.status === 'running') return job.progress >= 1 ? 'Enviando a Telegram…' : `Subiendo… ${Math.round(job.progress * 100)} %`;
    return 'En cola';
  };
  const act = (name, title, run) => h('button', { class: 'upload-act', type: 'button', title, 'aria-label': title, onclick: run }, icon(name), h('span', {}, title));

  function row(job) {
    let r = rows.get(job);
    if (!r) {
      r = { bar: h('i'), state: h('span', { class: 'state' }), name: h('div', { class: 'name' }), acts: h('div', { class: 'upload-acts' }) };
      r.el = h('div', { class: 'upload-row' }, r.name, h('div', { class: 'progress' }, r.bar), r.state, r.acts);
      rows.set(job, r);
    }
    r.name.textContent = r.name.title = job.rel || job.name || job.file.name;
    r.bar.style.width = `${Math.round(job.progress * 100)}%`;
    r.state.textContent = r.state.title = label(job);
    const failed = job.status === 'error';
    if (r.failed !== failed) {
      r.failed = failed;
      r.el.classList.toggle('error', failed);
      fill(r.acts, ...(failed ? [act('refresh', 'Reintentar', () => controller.retry(job)), act('edit', 'Renombrar', () => controller.rename(job)), act('close', 'Ignorar', () => controller.skip(job))] : []));
    }
    return r.el;
  }

  function paint() {
    paintTimer = null;
    const q = controller.queue();
    if (!root && dismissed && q.counts.error <= seenFailed) return;
    dismissed = false; ensure();
    const { done, skipped, error, queued } = q.counts;
    count.textContent = `${num(done + skipped)}/${num(q.jobs.length)}${q.bytesDone ? ` · ${formatBytes(q.bytesDone)}` : ''}`;
    total.style.width = `${q.jobs.length ? ((done + skipped) / q.jobs.length) * 100 : 0}%`;
    const held = q.held.length ? `${num(q.held.length)} esperan a que Telegram deje crear carpetas (hacia las ${clock(q.heldUntil)})` : '';
    note.textContent = pauseText(q) || held; note.hidden = !note.textContent;
    const failed = []; for (const j of q.failedJobs) { if (failed.length >= MAX_FAILED) break; failed.push(j); }
    const shown = [...failed, ...q.runningJobs, ...q.upcoming(NEXT)];
    const more = [error > failed.length && `${num(error - failed.length)} fallidos más`, queued > NEXT && `${num(queued - Math.min(queued, NEXT))} en cola`].filter(Boolean);
    const nodes = shown.map(row);
    for (const job of rows.keys()) if (!shown.includes(job)) rows.delete(job);
    if (nodes.length !== list.childElementCount - (list.querySelector('.upload-more') ? 1 : 0) || nodes.some((n, i) => list.children[i] !== n)) fill(list, ...nodes);
    list.querySelector('.upload-more')?.remove();
    if (more.length) list.append(h('p', { class: 'upload-more' }, `… y ${more.join(' · ')}`));
  }

  return {
    /** Algo cambió: se repinta como mucho 5 veces por segundo. */
    update() { clearTimeout(closeTimer); paintTimer ??= setTimeout(paint, EVERY); },
    /** Resumen cuando la cola queda vacía. */
    finish({ done, failed, skipped = 0 }) {
      clearTimeout(paintTimer); paint();
      dismissed = false;
      if (!root) return;
      const parts = [`${num(done)} subido${done === 1 ? '' : 's'}`];
      if (failed) parts.push(`${num(failed)} con error`);
      if (skipped) parts.push(`${num(skipped)} ignorado${skipped === 1 ? '' : 's'}`);
      fill(foot, h('span', { class: failed ? 'bad' : 'ok' }, failed || skipped ? parts.join(', ') : `${parts[0]} correctamente`),
        failed ? h('div', { class: 'upload-foot-acts' },
          h('button', { class: 'btn', type: 'button', onclick: () => controller.skip() }, 'Ignorar fallidos'),
          h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { fill(foot); controller.retryFailed(); } }, 'Reintentar')) : null);
    },
    /** Cierra el panel pasados `ms` (si no hay errores que revisar ni subidas nuevas). */
    closeLater(ms = 2200) { clearTimeout(closeTimer); closeTimer = setTimeout(() => { if (!controller.queue().running) close(); }, ms); },
    clearFoot: () => root && fill(foot),
  };
}
