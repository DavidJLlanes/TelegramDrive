// Arrastrar una hoja inferior hacia abajo para cerrarla: sigue al dedo y, al soltar, se cierra si se bajó bastante o deprisa.
const CLOSE_AT = 90;      // px
const FLICK = 0.5;        // px por ms

export function dragToClose(sheet, handle, close) {
  let start = null;
  handle.addEventListener('pointerdown', (e) => {
    start = { y: e.clientY, t: performance.now(), id: e.pointerId };
    handle.setPointerCapture(e.pointerId);
    sheet.style.transition = 'none';
  });
  handle.addEventListener('pointermove', (e) => {
    if (start?.id === e.pointerId) sheet.style.transform = `translateY(${Math.max(0, e.clientY - start.y)}px)`;
  });
  const end = (e) => {
    if (start?.id !== e.pointerId) return;
    const dy = e.clientY - start.y;
    const speed = dy / Math.max(1, performance.now() - start.t);
    start = null;
    if (e.type === 'pointerup' && (dy > CLOSE_AT || (dy > 24 && speed > FLICK))) { close(); return; }
    sheet.style.transition = ''; sheet.style.transform = '';
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}
