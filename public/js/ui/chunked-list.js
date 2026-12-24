// Lista virtualizada por bloques: solo existen en la página las tarjetas cercanas a lo que se ve. Cada bloque son varias filas
// completas de la cuadrícula; al alejarse se vacía y conserva su altura, así el scroll no salta aunque las filas midan distinto.
const ROWS = 6;          // filas por bloque
const MARGIN = 900;      // px por encima y por debajo que se mantienen pintados
const GUESS = { grid: 250, list: 66, track: 58 }; // altura de fila hasta poder medir una real

/** Columnas de una cuadrícula ya colocada en la página. */
const columnsOf = (grid) => Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length);

/** `make(item)` crea la tarjeta. Devuelve { el, append(items), destroy() }; `el` debe estar en la página antes de llamar a `append`. */
export function chunkedList({ className, view = 'grid', make }) {
  const el = document.createElement('div');
  el.className = 'chunks';
  el.setAttribute('role', 'list');
  let items = [];
  let blocks = [];
  let columns = 0;
  let rowHeight = GUESS[view] ?? GUESS.grid;

  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const block = blocks.find((b) => b.el === e.target);
      if (!block) continue;
      if (e.isIntersecting) show(block); else hide(block);
    }
  }, { rootMargin: `${MARGIN}px 0px` });

  function show(block) {
    if (block.shown) return;
    block.shown = true;
    block.el.style.minHeight = '';
    block.el.replaceChildren();
    block.el.append(...items.slice(block.from, block.to).map(make));
  }

  function hide(block) {
    if (!block.shown || block.el.contains(document.activeElement)) return; // no se quita la tarjeta que tiene el foco
    const height = block.el.offsetHeight;
    if (!height) return;
    rowHeight = height / Math.ceil((block.to - block.from) / columns);
    block.shown = false;
    block.el.style.minHeight = `${height}px`;
    block.el.replaceChildren();
  }

  function addBlock(from) {
    const block = { from, to: Math.min(from + ROWS * columns, items.length), shown: false, el: document.createElement('div') };
    block.el.className = className;
    block.el.setAttribute('role', 'presentation');
    block.el.style.minHeight = `${Math.ceil((block.to - from) / columns) * rowHeight}px`;
    el.append(block.el);
    blocks.push(block);
    return block;
  }

  function build(from) {
    let y = blocks.length ? Infinity : el.getBoundingClientRect().top;
    for (let i = from; i < items.length; i += ROWS * columns) {
      const block = addBlock(i);
      if (y < innerHeight + 200) { show(block); y += block.el.offsetHeight; } // lo que se ve se pinta ya, sin esperar al observador
      io.observe(block.el);
    }
  }

  function measure() {
    const probe = document.createElement('div');
    probe.className = className;
    el.append(probe);
    const n = columnsOf(probe);
    probe.remove();
    return n;
  }

  function rebuild() {
    io.disconnect(); blocks = []; el.replaceChildren();
    build(0);
  }

  const ro = new ResizeObserver(() => {
    if (!el.isConnected) { io.disconnect(); ro.disconnect(); return; } // la vista se repintó: nada que vigilar
    if (!items.length) return;
    const n = measure();
    if (n !== columns) { columns = n; rebuild(); } // al girar el móvil o cambiar el ancho, las filas se reparten de nuevo
  });

  return {
    el,
    append(more) {
      const from = items.length;
      items = [...items, ...more];
      if (!columns) { columns = measure(); ro.observe(el); }
      const last = blocks.at(-1);
      let next = from;
      if (last && last.to - last.from < ROWS * columns) { // completa el último bloque antes de añadir otros
        const was = last.to;
        last.to = Math.min(last.from + ROWS * columns, items.length);
        if (last.shown) last.el.append(...items.slice(was, last.to).map(make));
        else last.el.style.minHeight = `${Math.ceil((last.to - last.from) / columns) * rowHeight}px`;
        next = last.to;
      }
      build(next);
    },
    destroy() { io.disconnect(); ro.disconnect(); },
  };
}
