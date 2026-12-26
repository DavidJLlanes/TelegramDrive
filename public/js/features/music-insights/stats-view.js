// Estadísticas de escucha por periodo, con resumen anual («tu año en música») y el análisis de canciones pendiente.
import { h, fill } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { navigateLib } from '../../core/router.js';
import { navigateView } from '../../core/views.js';
import { coverImage, plural } from '../../ui/cards.js';
import { trackTitle } from '../../core/tags.js';
import { playList } from '../../players/audio-player.js';
import { insightsApi } from '../music-analysis/api.js';
import { bulkPanel } from './bulk.js';

export const STATS = 'estadisticas';
const RANGES = [['week', 'Semana'], ['month', 'Mes'], ['year', 'Este año'], ['all', 'Siempre']];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const num = (n) => Number(n || 0).toLocaleString('es-ES');

export async function loadStats(parts) {
  const range = RANGES.some(([k]) => k === parts[0]) ? parts[0] : 'month';
  const [stats, pending] = await Promise.all([insightsApi.stats(range), insightsApi.pending(1)]);
  return { stats, pending };
}

const hours = (seconds) => (seconds >= 3600 ? `${num(Math.round(seconds / 360) / 10)} h` : `${num(Math.round(seconds / 60))} min`);
const tile = (value, label) => h('div', { class: 'st-tile' }, h('strong', {}, value), h('span', {}, label));
const art = (cover, glyph) => { const box = h('span', { class: 'st-art' }, icon(glyph)); if (cover) box.prepend(coverImage(box, cover, { loading: 'lazy' })); return box; };

/** Barra proporcional (ancho por variable CSS: la CSP no permite estilos en línea). */
function bar(value, max) {
  const el = h('span', { class: 'st-bar' }, h('i'));
  el.firstChild.style.setProperty('--w', `${max ? Math.max(3, (value / max) * 100) : 0}%`);
  return el;
}

function rows(title, items, make) {
  if (!items.length) return null;
  const max = Math.max(...items.map((i) => i.plays));
  return h('section', { class: 'pg-panel' }, h('h2', {}, title), h('ol', { class: 'st-list' }, items.map((item, i) => {
    const { main, sub, cover, glyph, open } = make(item);
    return h('li', { class: 'st-row', onclick: open },
      h('span', { class: 'st-rank' }, i + 1), art(cover, glyph),
      h('span', { class: 'st-main' }, h('strong', {}, main), sub ? h('span', {}, sub) : null, bar(item.plays, max)),
      h('span', { class: 'st-plays' }, plural(item.plays, 'vez', 'veces')));
  })));
}

function chart(title, values, labels) {
  const max = Math.max(...values, 1);
  return h('section', { class: 'pg-panel' }, h('h2', {}, title), h('div', { class: 'st-chart', role: 'img', 'aria-label': title }, values.map((v, i) => {
    const col = h('span', { class: 'st-col', title: `${labels[i]}: ${plural(v, 'escucha', 'escuchas')}` }, h('i'), h('small', {}, i % Math.ceil(values.length / 12) === 0 ? labels[i] : ''));
    col.firstChild.style.setProperty('--h', `${(v / max) * 100}%`);
    return col;
  })));
}

function wrapped(s) {
  const year = new Date().getFullYear();
  const month = [...s.months].sort((a, b) => b.plays - a.plays)[0];
  const facts = [
    [hours(s.totals.seconds), 'escuchando música'],
    s.artists[0] && [s.artists[0].name, 'tu artista del año'],
    s.tracks[0] && [trackTitle(s.tracks[0]), `tu canción del año (${plural(s.tracks[0].plays, 'vez', 'veces')})`],
    s.genres[0] && [s.genres[0].name, 'tu género'],
    month && [MONTHS[month.month - 1], 'el mes que más escuchaste'],
    s.bpm && [`${s.bpm} BPM`, 'tu tempo medio'],
  ].filter(Boolean);
  return h('section', { class: 'st-wrapped' }, h('span', { class: 'st-kicker' }, `Tu ${year} en música`),
    h('div', { class: 'st-facts' }, facts.map(([big, small]) => h('div', {}, h('strong', {}, big), h('span', {}, small)))));
}

export function renderStats(el, { data }) {
  const { stats: s, pending } = data;
  const tabs = h('div', { class: 'chips st-tabs', role: 'tablist' }, RANGES.map(([k, label]) => h('button', {
    class: 'chip', type: 'button', role: 'tab', 'aria-selected': String(k === s.range), onclick: () => navigateView(STATS, k),
  }, label)));
  if (!s.totals.plays) {
    fill(el, tabs, h('div', { class: 'empty' }, icon('trend'), h('strong', {}, 'Todavía no hay escuchas en este periodo'), h('span', {}, 'Cada canción cuenta al pasar de 30 segundos (o la mitad, si es corta).')), bulkPanel(pending));
    return;
  }
  const hoursOfDay = Array.from({ length: 24 }, (_, i) => s.hours.find((x) => x.hour === i)?.plays ?? 0);
  fill(el, tabs,
    s.range === 'year' ? wrapped(s) : null,
    h('div', { class: 'st-tiles' }, tile(num(s.totals.plays), 'escuchas'), tile(hours(s.totals.seconds), 'de música'), tile(num(s.totals.tracks), 'canciones distintas'),
      tile(num(s.totals.days), s.totals.days === 1 ? 'día con música' : 'días con música'), s.bpm ? tile(`${s.bpm}`, 'BPM medio') : null),
    rows('Canciones más escuchadas', s.tracks, (f) => ({
      main: trackTitle(f), sub: [f.tags?.artist, f.tags?.album].filter(Boolean).join(' · '), cover: f.thumb ? f.id : null, glyph: 'music',
      open: () => playList(s.tracks, { startId: f.id }),
    })),
    rows('Artistas', s.artists, (a) => ({ main: a.name, cover: a.cover, glyph: 'user', open: () => navigateLib('artist', a.name) })),
    rows('Álbumes', s.albums, (a) => ({ main: a.album, sub: a.band, cover: a.cover, glyph: 'disc', open: () => navigateLib('album', a.band, a.album) })),
    rows('Géneros', s.genres, (g) => ({ main: g.name, glyph: 'tag', open: () => navigateLib('genre', g.name) })),
    s.range === 'year' || s.range === 'all' ? chart('Por meses', Array.from({ length: 12 }, (_, i) => s.months.find((m) => m.month === i + 1)?.plays ?? 0), MONTHS.map((m) => m.slice(0, 3))) : null,
    chart('Por horas del día', hoursOfDay, hoursOfDay.map((_, i) => `${i}h`)),
    bulkPanel(pending));
}
