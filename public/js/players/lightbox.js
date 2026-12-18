// Visor inmediato: miniatura -> WebP de 2560 px -> original solo al ampliar.
import { leave } from '../core/motion.js';
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { contentUrl, previewUrl, thumbUrl } from '../core/api.js';
import { formatBytes } from '../core/format.js';
import { saveAs, prefetchSave, savedBlob, shareBlob, sharesFiles } from '../ui/save-as.js';
import { download } from '../ui/download.js';
import { toast } from '../ui/toast.js';

let closeActive = null;
const SWIPE = 60;

export function openLightbox(file, list = []) {
  closeActive?.(true); // jamás dejar dos visores superpuestos
  const queue = list.length ? list : [file];
  let index = Math.max(0, queue.findIndex((f) => f.id === file.id));
  const previousFocus = document.activeElement;
  const previousOverflow = document.body.style.overflow;
  const placeholder = h('img', { class: 'lb-placeholder', alt: '', draggable: 'false' });
  const img = h('img', { class: 'lb-photo', alt: file.name, draggable: 'false' });
  const stage = h('div', { class: 'lb-stage loading' }, placeholder, img);
  const title = h('div', { class: 'title' });
  const foot = h('div', { class: 'lb-foot', role: 'status' });
  let full = false;
  let serial = 0;
  let startX = null;
  let swipedAt = 0;
  let preloaded = null;

  const close = (immediate = false) => {
    if (closeActive !== close) return;
    closeActive = null;
    document.removeEventListener('keydown', onKey);
    document.body.style.overflow = previousOverflow;
    preloaded && (preloaded.src = '');
    img.removeAttribute('src'); placeholder.removeAttribute('src');
    if (immediate) box.remove(); else leave(box);
    previousFocus?.focus?.();
  };
  const step = (delta) => { if (queue.length > 1) show(index + delta); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  };
  const preloadNext = () => {
    if (queue.length < 2) return;
    const next = queue[(index + 1) % queue.length];
    preloaded && (preloaded.src = '');
    preloaded = new Image();
    preloaded.src = previewUrl(next.id);
  };
  const show = (i) => {
    index = (i + queue.length) % queue.length;
    const f = queue[index];
    const ticket = ++serial;
    full = false;
    preloaded && (preloaded.src = ''); preloaded = null;
    stage.classList.add('loading'); stage.classList.remove('zoomed');
    img.classList.remove('ready'); placeholder.classList.remove('hidden');
    title.textContent = f.name;
    foot.textContent = (index + 1) + ' / ' + queue.length + ' · ' + formatBytes(f.size);
    img.alt = f.name;
    img.onload = () => {
      if (ticket !== serial) return;
      stage.classList.remove('loading'); img.classList.add('ready');
      placeholder.classList.add('hidden');
      if (!full) preloadNext();
    };
    img.onerror = () => {
      if (ticket !== serial) return;
      if (!full) { full = true; img.src = contentUrl(f.id); return; }
      stage.classList.remove('loading');
      title.textContent = f.name + ' — no se puede mostrar';
    };
    placeholder.src = thumbUrl(f.id);
    img.src = previewUrl(f.id);
    saveBtn.classList.remove('busy', 'armed');
    prefetchSave(f);
  };
  img.onclick = () => {
    if (Date.now() - swipedAt < 400) return;
    const zooming = !stage.classList.contains('zoomed');
    stage.classList.toggle('zoomed', zooming);
    if (zooming && !full) {
      full = true;
      // Mantener la vista previa visible mientras llega el original.
      const original = new Image();
      const ticket = serial;
      original.onload = () => { if (ticket === serial && closeActive === close) img.src = original.src; };
      original.src = contentUrl(queue[index].id);
    }
  };
  stage.addEventListener('touchstart', (e) => {
    startX = stage.classList.contains('zoomed') ? null : e.touches[0]?.clientX;
  }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (startX === null) return;
    const dx = e.changedTouches[0].clientX - startX;
    if (Math.abs(dx) > SWIPE) { swipedAt = Date.now(); step(dx < 0 ? 1 : -1); }
    startX = null;
  }, { passive: true });
  stage.addEventListener('click', (e) => { if (e.target === stage && Date.now() - swipedAt >= 400) close(); });

  // Cerrar (esquina superior izquierda) y descargar (esquina superior derecha)
  const closeBtn = h('button', { class: 'btn-icon lb-corner', type: 'button', 'aria-label': 'Cerrar', title: 'Cerrar', onclick: () => close() }, icon('close'));
  const saveBtn = h('button', { class: 'btn-icon lb-corner', type: 'button', 'aria-label': 'Descargar', title: 'Descargar', onclick: () => save() }, icon('download'));
  // Móvil: siempre la hoja del sistema, sin diálogo. Si la imagen aún se descarga, el botón gira y se abre al terminar;
  // si iOS ya no acepta abrirla sin un toque nuevo, el botón queda resaltado: un segundo toque la abre al instante.
  const save = async () => {
    const f = queue[index];
    if (!sharesFiles(f)) return saveAs(f);
    const ready = savedBlob(f);
    const share = (blob) => shareBlob(f, blob).then(() => saveBtn.classList.remove('armed'), (err) => {
      if (err.name === 'NotAllowedError') { saveBtn.classList.add('armed'); toast('Imagen lista: toca de nuevo para guardarla'); } else if (err.name !== 'AbortError') download(f);
    });
    if (ready) return share(ready);
    if (saveBtn.classList.contains('busy')) return undefined;
    saveBtn.classList.add('busy');
    try {
      const blob = await prefetchSave(f);
      if (queue[index] === f && closeActive === close) await share(blob);
    } catch { download(f); } finally { saveBtn.classList.remove('busy'); }
    return undefined;
  };
  stage.addEventListener('contextmenu', (e) => e.preventDefault()); // sin menú contextual al mantener pulsado
  const box = h('div', { class: 'lightbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Visor de imágenes' },
    h('div', { class: 'viewer-bar' }, closeBtn, title, saveBtn),
    stage, foot,
    queue.length > 1 && h('button', { class: 'lb-nav lb-prev', type: 'button', 'aria-label': 'Anterior', onclick: () => step(-1) }, icon('chevronLeft')),
    queue.length > 1 && h('button', { class: 'lb-nav lb-next', type: 'button', 'aria-label': 'Siguiente', onclick: () => step(1) }, icon('chevronRight')));
  closeActive = close;
  document.body.append(box);
  document.body.style.overflow = 'hidden';
  document.addEventListener('keydown', onKey);
  closeBtn.focus({ preventScroll: true });
  show(index);
}
