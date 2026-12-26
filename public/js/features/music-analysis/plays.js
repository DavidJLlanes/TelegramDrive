// Cuenta una escucha cuando la canción lleva sonando 30 s (o la mitad, si es más corta). Si falla la red, se reintenta luego.
const KEY = 'tgd.plays-pending';
const MIN_SECONDS = 30;

const pendingList = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
const savePending = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list.slice(-200))); } catch { /* modo privado */ } };

/** ¿Ya cuenta como escuchada? Sin DOM. */
export const listened = (played, duration) => played >= Math.min(MIN_SECONDS, Number.isFinite(duration) && duration > 0 ? duration / 2 : MIN_SECONDS);

// Solo se guarda para reintentar si falló la red (sin respuesta); si el servidor la rechazó (canción borrada…), se descarta.
const keep = (err, id) => { if (!err?.status) savePending([...pendingList(), id]); };

export function createPlayCounter(audio, send) {
  let id = null; let counted = false; let played = 0; let last = null;
  const flush = async () => {
    const list = pendingList();
    if (!list.length) return;
    savePending([]);
    for (const item of list) await send(item).catch((err) => keep(err, item));
  };
  audio.addEventListener('timeupdate', () => {
    if (!id || counted || audio.paused) { last = audio.currentTime; return; }
    const t = audio.currentTime;
    if (last !== null && t > last && t - last < 2) played += t - last; // solo tiempo escuchado de verdad (sin saltos)
    last = t;
    if (listened(played, audio.duration)) {
      counted = true;
      const target = id;
      send(target).then(flush, (err) => keep(err, target));
    }
  });
  return { reset(next) { id = next; counted = false; played = 0; last = null; } };
}
