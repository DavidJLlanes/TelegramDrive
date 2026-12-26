import { leave } from '../../core/motion.js';
import { h, fill } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { BANDS, GAIN_RANGE, PRESETS } from './presets.js';

/** Opciones del desplegable agrupadas: Básicos, Electrónica y Otros estilos. */
function groups(current) {
  const byGroup = new Map();
  for (const [key, p] of Object.entries(PRESETS)) {
    if (!byGroup.has(p.group)) byGroup.set(p.group, []);
    byGroup.get(p.group).push(h('option', { value: key, selected: current === key }, p.label));
  }
  const out = [...byGroup].map(([label, options]) => h('optgroup', { label }, ...options));
  return out;
}
import { FADE_CHOICES } from './settings.js';

const isIos = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Panel flotante de sonido. `ctl`: { get(), update(patch), setBand(i, db), supported, canMix }. */
export function createFxPanel(ctl) {
  let root = null;
  const close = () => { leave(root); root = null; };

  function paint() {
    const s = ctl.get();
    const sliders = BANDS.map((band, i) => {
      const input = h('input', { class: 'range fx-band', type: 'range', min: -GAIN_RANGE, max: GAIN_RANGE, step: 1, value: s.gains[i], 'aria-label': `${band.label}`, disabled: !s.eq });
      input.addEventListener('input', () => ctl.setBand(i, Number(input.value)));
      return h('label', { class: 'fx-col' }, h('span', { class: 'fx-hz' }, band.label), input, h('span', { class: 'fx-db' }, `${s.gains[i] > 0 ? '+' : ''}${s.gains[i]} dB`));
    });
    const preset = h('select', { class: 'fl-select', 'aria-label': 'Preajuste', disabled: !s.eq, onchange: (e) => ctl.update({ preset: e.target.value, gains: [...PRESETS[e.target.value].gains] }) },
      s.preset === 'custom' ? h('option', { value: 'custom', selected: true }, 'Personalizado') : null,
      groups(s.preset));
    const fade = h('select', { class: 'fl-select', 'aria-label': 'Mezcla entre canciones', disabled: !ctl.canMix, onchange: (e) => ctl.update({ fade: Number(e.target.value) }) },
      FADE_CHOICES.map((n) => h('option', { value: n, selected: s.fade === n }, n ? `${n} segundos` : 'Desactivado')));
    fill(root.querySelector('.fx-body'),
      h('section', {}, h('label', { class: 'fx-switch' }, h('input', { type: 'checkbox', checked: s.eq, onchange: (e) => ctl.update({ eq: e.target.checked }) }), h('strong', {}, 'Ecualizador')), preset,
        h('div', { class: 'fx-bands' }, sliders),
        isIos ? h('p', { class: 'fx-note' }, 'En iPhone y iPad el ecualizador puede cortar la música al bloquear la pantalla. Si te pasa, desactívalo.') : null,
        ctl.supported ? null : h('p', { class: 'fx-note' }, 'Este navegador no admite el ecualizador.')),
      h('section', {}, h('strong', {}, 'Mezcla entre canciones'), fade,
        h('p', { class: 'fx-note' }, ctl.canMix
          ? 'El final de cada canción suena a la vez que el principio de la siguiente, como en una sesión de DJ.'
          : 'En iPhone y iPad el sistema controla el volumen de las web apps, así que la mezcla no puede aplicarse.')),
      h('section', {}, h('label', { class: 'fx-switch' }, h('input', { type: 'checkbox', checked: s.normalize, onchange: (e) => ctl.update({ normalize: e.target.checked }) }), h('strong', {}, 'Igualar volumen')),
        h('p', { class: 'fx-note' }, ctl.canMix
          ? 'Cada canción se mide al reproducirla por primera vez y las más fuertes se bajan al nivel de las demás. Con el ecualizador activado también se suben las flojas.'
          : 'En iPhone y iPad solo funciona con el ecualizador activado (el sistema no deja cambiar el volumen de otra forma).')));
  }

  return {
    toggle() {
      if (root) { close(); return; }
      root = h('aside', { class: 'fx-panel', 'aria-label': 'Sonido' },
        h('div', { class: 'ly-head' }, h('strong', {}, 'Sonido'), h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-label': 'Cerrar', onclick: close }, icon('close'))),
        h('div', { class: 'fx-body' }));
      document.body.append(root);
      paint();
    },
    repaint: () => root && paint(),
  };
}
