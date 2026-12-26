import { h, fill as setChildren } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { contentUrl, thumbUrl } from '../core/api.js';
import { appState, prefs } from '../core/store.js';
import { formatTime } from '../core/format.js';
import { trackTitle, trackSubtitle } from '../core/tags.js';
import { saveAs } from '../ui/save-as.js';
import { tint } from '../core/color.js';
import { createQueue } from './audio-queue.js';
import { playerMenuButton } from './bar-menu.js';
import { saveResume, clearResume } from './resume.js';
import { emitAudioReady } from './audio-hooks.js';
import { toggleQueuePanel, refreshQueuePanel } from '../ui/queue-panel.js';
import { setMetadata, setPlaying, setupSession } from './media-session.js';
import { createRecovery } from './recovery.js';
import { isSaved } from '../core/offline.js';

const queue = createQueue();
let bar = null;
let audio = null;
const ui = {};
let lastSave = 0;
let recovery = null;

/** Las pistas guardadas sin conexión pasan por el service worker (`?offline=1`); el resto va directo a la red. */
const trackUrl = (file) => (isSaved(file.id) ? `${contentUrl(file.id)}?offline=1` : contentUrl(file.id));

/** Guarda la cola y la posición (solo ids) para retomar al volver a abrir la aplicación. */
const MAX_SAVED = 5000;
function persist() {
  lastSave = Date.now();
  if (!queue.length) return;
  // colas enormes: se guarda una ventana alrededor de la pista actual (el servidor limita la consulta al restaurar)
  const start = queue.length > MAX_SAVED ? Math.max(0, queue.index - 100) : 0;
  saveResume({ ids: queue.ordered.slice(start, start + MAX_SAVED).map((f) => f.id), pos: queue.index - start, time: audio?.currentTime ?? 0, shuffle: queue.shuffle, repeat: queue.repeat });
}

const REPEAT_ICON = { off: 'repeat', all: 'repeat', one: 'repeatOne' };
const REPEAT_LABEL = { off: 'Repetir: desactivado', all: 'Repetir toda la lista', one: 'Repetir esta canción' };
const fill = (input, fraction) => input.style.setProperty('--p', `${(fraction * 100).toFixed(1)}%`);

function toggleButton(label, name, onclick) {
  return h('button', { class: 'btn btn-icon toggle', 'aria-label': label, 'aria-pressed': 'false', onclick }, icon(name));
}

function build() {
  audio = new Audio();
  audio.preload = 'metadata';
  // Sin deslizador de volumen (móvil y pantallas estrechas): siempre al 100 % y manda el volumen del sistema.
  // Antes quedaba al 80 % (−2 dB) sin forma de subirlo en el móvil. Al 100 % el audio sale tal cual, sin pérdida.
  audio.volume = matchMedia('(max-width: 900px)').matches ? 1 : prefs.volume;

  ui.title = h('div', { class: 'audio-title' });
  ui.sub = h('div', { class: 'audio-sub' });
  ui.play = h('button', { class: 'btn btn-icon play', 'aria-label': 'Reproducir/Pausar', onclick: toggle }, icon('play'));
  ui.seek = h('input', { class: 'range', type: 'range', min: 0, max: 1000, value: 0, 'aria-label': 'Posición' });
  ui.cur = h('span', {}, '0:00');
  ui.dur = h('span', {}, '0:00');
  ui.vol = h('input', { class: 'range hide-mobile', type: 'range', min: 0, max: 1, step: 0.02, value: audio.volume, 'aria-label': 'Volumen' });
  ui.art = h('div', { class: 'audio-art' }, icon('music'));
  ui.mute = h('button', { class: 'btn btn-icon hide-mobile', 'aria-label': 'Silenciar', onclick: () => { audio.muted = !audio.muted; syncVolume(); } }, icon('volume'));
  ui.shuffle = toggleButton('Orden aleatorio', 'shuffle', () => { queue.toggleShuffle(); syncModes(); });
  ui.repeat = toggleButton(REPEAT_LABEL.off, 'repeat', () => { queue.cycleRepeat(); syncModes(); });

  ui.seek.addEventListener('input', () => { fill(ui.seek, ui.seek.value / 1000); if (audio.duration) audio.currentTime = (ui.seek.value / 1000) * audio.duration; });
  ui.vol.addEventListener('input', () => { fill(ui.vol, Number(ui.vol.value)); audio.volume = Number(ui.vol.value); audio.muted = false; prefs.save('volume', ui.vol.value); syncVolume(); });
  fill(ui.vol, audio.volume);

  bar = h('section', { class: 'audio-bar', 'aria-label': 'Reproductor de música' },
    h('div', { class: 'audio-info' }, ui.art, h('div', { class: 'audio-text' }, ui.title, ui.sub)),
    h('div', { class: 'audio-controls' }, ui.shuffle,
      h('button', { class: 'btn btn-icon', 'aria-label': 'Anterior', onclick: () => go(queue.prev()) }, icon('prev')), ui.play,
      h('button', { class: 'btn btn-icon', 'aria-label': 'Siguiente', onclick: () => go(queue.next()) }, icon('next')), ui.repeat),
    h('div', { class: 'audio-seek' }, ui.cur, ui.seek, ui.dur),
    h('div', { class: 'audio-volume' },
      h('button', { class: 'btn btn-icon', 'aria-label': 'Cola de reproducción', title: 'Cola de reproducción', onclick: () => toggleQueuePanel(panelApi) }, icon('queue')),
      ui.mute, ui.vol,
      playerMenuButton([
        { label: 'Guardar como…', icon: 'download', run: () => saveAs(queue.current()) },
        { label: 'Cerrar reproductor', icon: 'close', run: stop },
      ])));
  // Pestaña de cierre sobre la tarjeta (solo móvil, donde los botones de la derecha no caben)
  bar.append(h('button', { class: 'audio-tab', type: 'button', 'aria-label': 'Cerrar reproductor', onclick: stop }, icon('close')));
  document.body.append(bar);

  audio.addEventListener('play', () => syncPlay(true));
  audio.addEventListener('pause', () => syncPlay(false));
  audio.addEventListener('ended', () => { const next = queue.next(true); if (next) go(next); else syncPlay(false); });
  audio.addEventListener('loadedmetadata', () => { ui.dur.textContent = formatTime(audio.duration); });
  audio.addEventListener('timeupdate', () => {
    ui.cur.textContent = formatTime(audio.currentTime);
    if (audio.duration) { ui.seek.value = Math.round((audio.currentTime / audio.duration) * 1000); fill(ui.seek, audio.currentTime / audio.duration); }
    if (Date.now() - lastSave > 5000) persist();
  });
  recovery = createRecovery(audio);
  audio.addEventListener('error', () => { if (!recovery.onError()) ui.sub.textContent = 'No se pudo reproducir este archivo'; });
  // Al volver a la aplicación (o desbloquear el móvil) la interfaz puede haberse quedado desfasada: se repinta con el estado real.
  const resync = () => { if (document.visibilityState === 'hidden') return; syncPlay(!audio.paused); audio.dispatchEvent(new Event('timeupdate')); };
  document.addEventListener('visibilitychange', resync); window.addEventListener('pageshow', resync);
  setupSession(audio, { prev: () => go(queue.prev()), next: () => go(queue.next()) });
  syncModes();
  emitAudioReady(audio, bar);
}

const syncPlay = (playing) => {
  setChildren(ui.play, icon(playing ? 'pause' : 'play'));
  setPlaying(playing);
  document.body.classList.toggle('audio-live', playing); // el ecualizador de las tarjetas se detiene con la música parada
};
const syncVolume = () => setChildren(ui.mute, icon(audio.muted || audio.volume === 0 ? 'mute' : 'volume'));
const toggle = () => (audio.paused ? audio.play().catch(() => {}) : audio.pause());

function syncModes() {
  ui.shuffle.setAttribute('aria-pressed', String(queue.shuffle));
  ui.repeat.setAttribute('aria-pressed', String(queue.repeat !== 'off'));
  ui.repeat.setAttribute('aria-label', REPEAT_LABEL[queue.repeat]);
  setChildren(ui.repeat, icon(REPEAT_ICON[queue.repeat]));
}

function paintArt(file) {
  tint(ui.art, file.parent);
  setChildren(ui.art, icon('music'));
  if (!file.thumb) return;
  const img = h('img', { src: thumbUrl(file.id), alt: '' });
  img.addEventListener('error', () => img.remove());
  ui.art.append(img);
}

function go(file, { autoplay = true } = {}) {
  if (!file) return;
  recovery?.reset();
  audio.src = trackUrl(file);
  ui.title.textContent = trackTitle(file);
  ui.sub.textContent = trackSubtitle(file) || `${queue.position} de ${queue.length}`;
  ui.seek.value = 0; fill(ui.seek, 0); ui.cur.textContent = '0:00'; ui.dur.textContent = '0:00';
  paintArt(file);
  appState.set({ playingId: file.id });
  persist();
  refreshQueuePanel();
  setMetadata({ title: trackTitle(file), artist: file.tags?.artist, album: file.tags?.album, artUrl: file.thumb ? thumbUrl(file.id) : null });
  if (autoplay) audio.play().catch(() => {});
}

/** Operaciones que usa el panel de la cola. */
const panelApi = {
  queue,
  jump: (position) => go(queue.jump(position)),
  remove: (position) => { if (queue.removeAt(position)) { if (queue.current()) go(queue.current()); else stop(); } else { persist(); refreshQueuePanel(); } },
  move: (from, to) => { queue.move(from, to); persist(); refreshQueuePanel(); },
};

function stop() {
  audio.pause(); audio.removeAttribute('src'); audio.load();
  bar.hidden = true;
  document.body.classList.remove('has-player');
  clearResume();
  refreshQueuePanel(true);
  appState.set({ playingId: null });
}

/** Sustituye la cola por la lista completa de la carpeta, conservando la pista actual. */
export function extendQueue(list) {
  if (queue.extend(list) && !queue.current()?.tags) ui.sub.textContent = `${queue.position} de ${queue.length}`;
}

/** Reproduce `files` empezando por `startId` (o la primera); `shuffle` fuerza el modo aleatorio. */
export function playList(files, { startId, shuffle } = {}) {
  if (!files.length) return;
  ensureBar();
  const start = startId ?? (shuffle ? files[Math.floor(Math.random() * files.length)].id : files[0].id);
  queue.set(files, start, shuffle === undefined ? {} : { shuffle });
  syncModes();
  go(queue.current());
}

function ensureBar() {
  if (!bar) build();
  bar.hidden = false;
  document.body.classList.add('has-player');
  syncVolume();
}

/** Añade una canción justo después de la actual (o al final). Si no suena nada, empieza a reproducirla. */
export function enqueueTrack(file, { last = false } = {}) {
  if (!bar || !queue.length) { playList([file]); return false; }
  queue.enqueue(file, { last });
  persist();
  refreshQueuePanel();
  return true;
}

/** Deja preparada (en pausa) una cola guardada: el navegador no permite reproducir sin que el usuario pulse. */
export function restoreQueue(files, position, { time = 0, shuffle, repeat } = {}) {
  if (bar && !audio.paused) return;
  ensureBar();
  queue.restore(files, position, { shuffle, repeat });
  syncModes();
  const file = queue.current();
  go(file, { autoplay: false });
  audio.addEventListener('loadedmetadata', () => { if (time > 0 && time < audio.duration) audio.currentTime = time; }, { once: true });
}

/** Control desde fuera (atajos de teclado…). */
export const audioControls = {
  active: () => Boolean(bar && !bar.hidden && queue.current()),
  toggle: () => audio && toggle(),
  next: () => audio && go(queue.next()),
  /** ¿Hay una canción después de esta que sonaría sola al acabar? (No con «repetir una».) */
  hasNext: () => Boolean(queue.length) && queue.repeat !== 'one' && (queue.position < queue.length || queue.repeat === 'all'),
  /** Pasa a la siguiente como si la actual hubiera terminado (la usa la mezcla entre canciones). */
  mixNext: () => { if (!audio || queue.repeat === 'one') return false; const next = queue.next(true); if (!next) return false; go(next); return true; },
  prev: () => audio && go(queue.prev()),
  seekBy: (seconds) => { if (audio?.duration) audio.currentTime = Math.min(Math.max(audio.currentTime + seconds, 0), audio.duration); },
  volumeBy: (delta) => { audio.volume = Math.min(Math.max(Number(ui.vol.value) + delta, 0), 1); audio.muted = false; ui.vol.value = audio.volume; fill(ui.vol, audio.volume); prefs.save('volume', audio.volume); syncVolume(); },
  mute: () => { audio.muted = !audio.muted; syncVolume(); },
};

export const queueTracks = () => queue.ordered;
/** Operaciones sobre la cola (saltar, mover, quitar) para las vistas que la muestran. */
export const queueApi = panelApi;
export const playAudio = (file, list) => playList(list.length ? list : [file], { startId: file.id });
