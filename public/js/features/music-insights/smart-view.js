// Listas inteligentes: índice (con plantillas) y detalle con sus canciones.
import { h, fill } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { reload } from '../../core/drive.js';
import { navigateView } from '../../core/views.js';
import { card, plural } from '../../ui/cards.js';
import { trackList } from '../../ui/track-list.js';
import { confirmDialog } from '../../ui/modal.js';
import { toast, toastError } from '../../ui/toast.js';
import { playList } from '../../players/audio-player.js';
import { camelot } from '../music-analysis/core.js';
import { insightsApi } from '../music-analysis/api.js';
import { editSmartList } from './smart-editor.js';
import { PRESETS, describeRule } from './rules-meta.js';

export const SMART = 'inteligentes';

/** Etiqueta «128 · 8A» de cada fila (la lee track-list). */
const labelled = (files) => files.map((f) => {
  const i = f.insight ?? {};
  const label = [i.bpm ? `${Math.round(i.bpm)} BPM` : '', i.tone ? camelot(i.tone) : ''].filter(Boolean).join(' · ');
  return label ? { ...f, insight: { ...i, label } } : f;
});

export async function loadSmart(parts) {
  if (parts[0]) {
    const r = await insightsApi.smartTracks(parts[0]);
    return { open: { ...r, files: labelled(r.files) } };
  }
  return { lists: await insightsApi.smartLists() };
}

async function create(template) {
  const saved = await editSmartList(template);
  if (saved) navigateView(SMART, saved.id);
}

const playSmart = async (id, shuffle) => {
  try { const { files } = await insightsApi.smartTracks(id); if (files.length) playList(files, { shuffle }); else toast('La lista está vacía'); } catch (err) { toastError(err); }
};

export function smartTitle(page) { return page.data?.open?.list?.name ?? 'Listas inteligentes'; }
export function smartSub(page) {
  const open = page.data?.open;
  if (open) return `${open.list.rules.map(describeRule).join(open.list.match === 'any' ? ' o ' : ' · ') || 'Toda la música'} · ${plural(open.total, 'canción', 'canciones')}`;
  return 'Se rellenan solas con las reglas que elijas';
}

export function smartTools(page) {
  const open = page.data?.open;
  if (!open) return [h('button', { class: 'btn btn-primary', type: 'button', onclick: () => create() }, icon('plus'), 'Nueva lista')];
  const { list, files } = open;
  return [
    h('button', { class: 'btn btn-primary', type: 'button', disabled: !files.length, onclick: () => playList(files) }, icon('play'), 'Reproducir'),
    h('button', { class: 'btn', type: 'button', disabled: !files.length, onclick: () => playList(files, { shuffle: true }) }, icon('shuffle'), 'Aleatorio'),
    h('button', { class: 'btn', type: 'button', onclick: async () => { if (await editSmartList(list)) reload(); } }, icon('edit'), 'Editar'),
    h('button', { class: 'btn btn-danger', type: 'button', onclick: async () => {
      if (!(await confirmDialog({ title: 'Eliminar lista', message: `¿Eliminar «${list.name}»? Las canciones no se tocan.` }))) return;
      try { await insightsApi.removeSmart(list.id); navigateView(SMART); } catch (err) { toastError(err); }
    } }, icon('trash'), 'Eliminar'),
  ];
}

export function renderSmart(el, { data }) {
  if (data.open) {
    if (!data.open.files.length) { fill(el, h('div', { class: 'empty' }, icon('playlist'), h('strong', {}, 'Ninguna canción cumple las reglas'), h('span', {}, 'Edita la lista para ampliarlas.'))); return; }
    el.replaceChildren();
    trackList(el, data.open.files);
    return;
  }
  const cards = data.lists.map((l) => card({
    title: l.name, seed: `smart|${l.name}`, glyph: icon('sparkle', 'big'), sub: plural(l.count, 'canción', 'canciones'),
    open: () => navigateView(SMART, l.id), play: () => playSmart(l.id, l.sort === 'random'),
  }));
  const taken = new Set(data.lists.map((l) => l.name.toLowerCase()));
  const presets = PRESETS.filter((p) => !taken.has(p.name.toLowerCase()));
  fill(el,
    cards.length ? h('div', { class: 'cards' }, cards) : h('div', { class: 'empty' }, icon('sparkle'), h('strong', {}, 'Aún no tienes listas inteligentes'), h('span', {}, 'Crea una con tus reglas o empieza por una plantilla.')),
    presets.length ? h('section', { class: 'pg-panel' }, h('h2', {}, 'Plantillas'),
      h('p', { class: 'pg-hint' }, 'Créalas con un toque y ajústalas después. Las de BPM necesitan canciones analizadas (se analizan al reproducirlas o desde Estadísticas).'),
      h('div', { class: 'chips smart-presets' }, presets.map((p) => h('button', { class: 'chip', type: 'button', onclick: () => create(p) }, icon('plus'), p.name)))) : null);
}
