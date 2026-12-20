// iOS (y a veces Android) cierra las web apps en segundo plano cuando abres otras: al volver, la app arranca de cero.
// Desde la web no se puede impedir, pero sí volver justo donde estabas: carpeta o vista y posición del scroll.
// La música ya se recupera aparte (players/session.js).
import { transitioning } from '../core/motion.js';

const KEY = 'tgd.last';
const MAX_AGE = 12 * 60 * 60 * 1000;

const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    return v && typeof v.hash === 'string' && v.hash.startsWith('#') && Number.isFinite(v.at) ? v : null;
  } catch { return null; }
};
const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify({ hash: location.hash, y: Math.round(scrollY), at: Date.now() })); } catch { /* modo privado */ }
};

/** Al abrir sin ruta (como hace el sistema al relanzar la app), vuelve al último sitio. Devuelve el scroll a recuperar. */
export function restoreLastPlace() {
  if (location.hash && location.hash !== '#' && location.hash !== '#/') return 0; // abierta con un enlace concreto
  const last = read();
  if (!last || Date.now() - last.at > MAX_AGE || last.hash === '#/' || last.hash === '#') return 0;
  history.replaceState(history.state, '', `${location.pathname}${location.search}${last.hash}`);
  return Math.max(0, Number(last.y) || 0);
}

/** Guarda el sitio al navegar, al hacer scroll y justo antes de pasar a segundo plano. */
export function trackPlace() {
  let timer = 0;
  addEventListener('hashchange', save);
  addEventListener('scroll', () => { clearTimeout(timer); timer = setTimeout(save, 400); }, { passive: true });
  addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });
}

/** Recupera el scroll en cuanto la página tiene altura suficiente (máx. 3 s). */
export function restoreScroll(y) {
  if (!y) return;
  const until = performance.now() + 3000;
  const step = () => {
    const room = document.documentElement.scrollHeight - innerHeight;
    if (!transitioning() && (room >= y || performance.now() > until)) { scrollTo({ top: Math.min(y, Math.max(0, room)), behavior: 'instant' }); return; }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export const forgetPlace = () => { try { localStorage.removeItem(KEY); } catch { /* modo privado */ } };
