import { h, fill } from '../core/dom.js';
import { appState } from '../core/store.js';
import { watchScreen, transitioning } from '../core/motion.js';
import { screenBusy } from '../core/screen-key.js';
import { formatBytes } from '../core/format.js';
import { renderTopbar } from './topbar.js';
import { renderSearchBar } from './search-bar.js';
import { createFab } from './fab.js';
import { createSidebar } from './sidebar.js';
import { createSectionTabs } from './section-tabs.js';
import { createPageHeader } from './page-header.js';
import { renderExplorer, releaseExplorer, updateExplorer, foldersMissing } from './explorer.js';
import { markPlaying } from './live-marks.js';
import { createTabBar } from './tab-bar.js';
import { trackScroll } from './compact-head.js';
import { renderLibrary } from './library.js';
import { renderTrash } from './trash-view.js';
import { createSelectionBar } from './selection-bar.js';
import { renderPage } from './page-view.js';
import { showPruneGuard } from './prune-guard.js';

// Lo que no cambia el contenido de la vista: estadísticas (salvo el progreso de etiquetas con la biblioteca vacía), árbol lateral y aviso sin conexión.
const IGNORED = new Set(['stats', 'offline', 'folderPaths']); // folderPaths: solo lo usa el árbol lateral
function sameContent(last, s, render) {
  if (!last || last.render !== render) return false;
  const prev = last.s;
  for (const k of new Set([...Object.keys(prev), ...Object.keys(s)])) if (!IGNORED.has(k) && prev[k] !== s[k]) return false;
  if (render === renderExplorer && foldersMissing(prev) !== foldersMissing(s)) return false; // el aviso de carpetas perdidas depende del recuento
  return render !== renderLibrary || s.lib.items.length > 0 || s.lib.tracks.length > 0 || JSON.stringify(prev.stats?.tagging) === JSON.stringify(s.stats?.tagging);
}

/** Cambios que se aplican sobre lo ya pintado, sin rehacer la vista. */
function patched(explorer, prev, s, render) {
  if (render === renderExplorer) return updateExplorer(explorer, prev, s);
  if (prev.playingId === s.playingId || !sameContent({ s: { ...prev, playingId: s.playingId }, render }, s, render)) return false;
  markPlaying(explorer, prev.playingId, s.playingId); // en la biblioteca y las demás vistas solo cambia la marca «suena»
  return true;
}

export function renderShell(root, { onLogout }) {
  const syncNote = h('p', { class: 'sync-note', role: 'status' });
  const explorer = h('div', { class: 'content' });
  const foot = h('div', { class: 'foot-stats' });
  const banner = h('p', { class: 'sync-note warn', role: 'status', hidden: true });
  const main = h('main', { class: 'main' }, createSectionTabs(), banner, syncNote, createPageHeader(), explorer, foot);
  fill(root, h('div', { class: 'shell' }, createSidebar(), h('div', { class: 'column' }, h('div', { class: 'head' }, renderTopbar({ onLogout }), renderSearchBar()), main), createSelectionBar(), createFab(), createTabBar({ onLogout })));
  trackScroll();

  let lastPaint = null;
  const paint = (s) => {
    const sync = s.stats?.sync;
    syncNote.hidden = !(sync?.running || sync?.error);
    syncNote.textContent = sync?.error ? `Error de sincronización: ${sync.error}`
      : `Sincronizando con Telegram… ${sync?.scanned ?? 0} mensajes revisados. Puedes seguir usando la aplicación.`;
    if (!sync?.running && sync?.pruneBlocked) { syncNote.hidden = false; showPruneGuard(syncNote, sync.pruneBlocked); }
    if (!sync?.running && !sync?.error && !sync?.pruneBlocked && s.stats?.tagging?.running) {
      syncNote.hidden = false;
      syncNote.textContent = `Leyendo las etiquetas de tu música… quedan ${s.stats.tagging.pending}. La biblioteca se completa sola.`;
    }
    const offline = s.offline || s.stats?.health?.ok === false;
    const disk = !offline && s.stats?.disk;
    banner.hidden = !offline && !disk;
    banner.textContent = s.offline ? 'Sin conexión: puedes escuchar la música guardada en este dispositivo.'
      : /grupo|sesión/.test(s.stats?.health?.reason ?? '') ? s.stats.health.reason
        : 'Telegram no responde ahora mismo. Se reintenta solo; mientras tanto no se podrán abrir archivos nuevos.';
    if (disk) banner.textContent = `Al servidor le quedan ${formatBytes(disk.free)} libres: no se guardarán más carátulas y las subidas pueden pararse. Tus archivos están a salvo en Telegram.`;
    if (!sync?.running && !sync?.error && !sync?.pruneBlocked && s.stats?.retag?.running) {
      syncNote.hidden = false;
      syncNote.textContent = `Actualizando etiquetas… quedan ${s.stats.retag.pending ?? 0}.`;
    }
    const render = s.results !== null ? renderExplorer : s.section === 'library' ? renderLibrary : s.section === 'trash' ? renderTrash : s.section === 'page' ? renderPage : renderExplorer;
    document.body.dataset.section = s.section === 'page' ? s.page.id : s.section;
    explorer.classList.toggle('has-results', s.results !== null);
    // Sin rehacer las tarjetas si su contenido no cambió, y tocando solo las afectadas cuando se puede (evita parpadeos)
    if (!sameContent(lastPaint, s, render) && !(lastPaint?.render === render && patched(explorer, lastPaint.s, s, render))) {
      if (render !== renderExplorer) releaseExplorer();
      render(explorer);
    }
    lastPaint = { s, render };
    foot.textContent = s.stats ? `${s.stats.files} archivos en Telegram (${formatBytes(s.stats.bytes)})` : '';
  };
  let busy = screenBusy(appState.get());
  let staggerTimer = 0;
  let skeletonAt = 0;
  watchScreen(explorer, (s) => {
    const was = busy; busy = screenBusy(s);
    // Entrada escalonada solo si el esqueleto llegó a verse (no con la lista guardada, que aparece al instante)
    const seen = skeletonAt && performance.now() - skeletonAt > 150;
    paint(s);
    skeletonAt = explorer.querySelector('.skeleton') ? (skeletonAt || performance.now()) : 0;
    if (was && !busy && seen && !transitioning()) { // los datos llegaron tras el esqueleto: entrada escalonada (solo esta vez)
      explorer.classList.add('stagger');
      clearTimeout(staggerTimer); staggerTimer = setTimeout(() => explorer.classList.remove('stagger'), 900);
    }
  });
}
