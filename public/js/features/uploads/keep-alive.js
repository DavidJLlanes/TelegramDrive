// Mientras hay subidas: avisa antes de cerrar la página y evita que el equipo se duerma con la app a la vista.
let lock = null; let wanted = false;

async function hold() {
  if (!wanted || lock || document.visibilityState !== 'visible' || !navigator.wakeLock) return;
  try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); if (!wanted) lock?.release(); } catch { /* batería baja o no permitido */ }
}
const warn = (e) => { e.preventDefault(); e.returnValue = ''; };

export function keepAlive(on) {
  if (on === wanted) return;
  wanted = on;
  if (on) { addEventListener('beforeunload', warn); hold(); } else { removeEventListener('beforeunload', warn); lock?.release().catch(() => {}); }
}
document.addEventListener('visibilitychange', hold);
