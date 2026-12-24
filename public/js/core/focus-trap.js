const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Con una ventana modal abierta, el tabulador da la vuelta dentro de ella en vez de irse a la página de detrás. */
export function trapFocus(el) {
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const items = [...el.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null);
    if (!items.length) { e.preventDefault(); return; }
    const first = items[0]; const last = items.at(-1); const at = document.activeElement;
    if (e.shiftKey ? at === first || !items.includes(at) : at === last) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
  });
}
