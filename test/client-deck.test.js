import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Deck } from '../public/js/players/deck.js';
import { createCrossfade } from '../public/js/features/audio-fx/crossfade.js';
import { createQueue } from '../public/js/players/audio-queue.js';

/** <audio> de mentira: se adelanta a mano con `advance`. */
class FakeAudio extends EventTarget {
  #src = ''; paused = true; ended = false; seeking = false; currentTime = 0; duration = NaN; readyState = 0; volume = 1; muted = false; error = null;
  get src() { return this.#src; }
  set src(v) { this.#src = v; this.currentTime = 0; this.ended = false; this.paused = true; this.duration = 100; this.readyState = FakeAudio.ready; }
  removeAttribute() { this.#src = ''; this.readyState = 0; this.duration = NaN; }
  load() {}
  emit(type) { this.dispatchEvent(new Event(type)); }
  play() { if (this.paused) { this.paused = false; this.emit('play'); } return Promise.resolve(); }
  pause() { if (!this.paused) { this.paused = true; this.emit('pause'); } }
  advance(s) {
    if (this.paused || !this.#src || this.readyState < 1) return;
    this.currentTime = Math.min(this.duration, this.currentTime + s);
    this.emit('timeupdate');
    if (this.currentTime >= this.duration) { this.ended = true; this.paused = true; this.emit('ended'); }
  }
}
FakeAudio.ready = 4;

function setup({ songs = ['a', 'b', 'c'], seconds = 6 } = {}) {
  FakeAudio.ready = 4;
  const els = []; let clock = 0; let at = 0; const log = [];
  const deck = new Deck(() => { const el = new FakeAudio(); els.push(el); return el; });
  for (const type of ['play', 'pause', 'ended', 'loadedmetadata']) deck.addEventListener(type, () => log.push(type));
  const go = (i, mix) => { at = i; if (!mix || !deck.mixTo(songs[i])) deck.src = songs[i]; deck.play(); };
  deck.addEventListener('ended', () => { if (songs[at + 1]) go(at + 1); });
  const fade = createCrossfade(deck, { seconds: () => seconds, supported: true, now: () => clock, nextUrl: () => songs[at + 1] ?? null, mixNext: () => { go(at + 1, true); return true; } });
  const run = (s) => { for (let i = 0; i < Math.round(s * 10); i += 1) { clock += 100; els.forEach((e) => e.advance(0.1)); fade.tick(); } };
  const seek = (t) => { deck.currentTime = t; deck.element.emit('seeking'); };
  go(0);
  return { deck, els, fade, run, seek, go, log, by: (src) => els.find((e) => e.src === src), current: () => songs[at] };
}

test('la siguiente se prepara antes, entra desde cero y las dos se solapan con potencia constante', async () => {
  const s = setup(); s.run(70);
  assert.equal(s.els.length, 1, 'el segundo plato no se crea hasta que hace falta');
  s.run(10); assert.equal(s.by('b').paused, true);
  s.run(15); assert.equal(s.current(), 'b');
  const a = s.by('a'); const b = s.by('b');
  assert.ok(!a.paused && !b.paused && b.volume < 0.5 && a.volume > 0.85);
  s.run(2); assert.ok(Math.abs(a.volume ** 2 + b.volume ** 2 - 1) < 0.02);
  s.run(4); assert.equal(s.by('a'), undefined, 'la que acabó se descarga'); assert.equal(b.volume, 1);
  assert.ok(!s.log.includes('ended') && !s.log.includes('pause'), 'el resto de la app no nota ningún corte');
  s.deck.pause(); s.fade.tick();
});

test('si la nueva tarda en sonar, la que acaba no baja todavía', () => {
  const s = setup(); s.seek(90); s.run(1); const b = s.by('b'); b.advance = () => {};
  s.run(5); assert.equal(s.current(), 'b'); assert.equal(s.by('a').volume, 1); assert.equal(b.volume, 0);
  delete b.advance; s.run(0.2); s.run(2); assert.ok(b.volume > 0.4 && s.by('a').volume < 0.95);
  s.run(6); assert.equal(b.volume, 1);
});

test('si no llega a cargar, la canción acaba entera y se pasa a la siguiente como siempre', () => {
  const s = setup(); s.seek(90); FakeAudio.ready = 0; s.run(9); assert.equal(s.current(), 'a'); assert.equal(s.by('a').volume, 1);
  s.run(2); assert.equal(s.current(), 'b'); assert.equal(s.deck.element.volume, 1);
});

test('adelantar a los últimos segundos también mezcla, pero no mientras se arrastra', () => {
  const s = setup(); s.run(1); s.seek(96); s.run(0.5); assert.equal(s.current(), 'a');
  s.run(1); assert.equal(s.current(), 'b'); s.run(4); assert.equal(s.deck.element.volume, 1);
});

test('pausar en mitad de la mezcla para las dos y al reanudar sigue donde iba', () => {
  const s = setup(); s.seek(93); s.run(3.5); const a = s.by('a'); const b = s.by('b');
  s.deck.pause(); assert.ok(a.paused && b.paused); const v = b.volume; s.run(5); assert.equal(b.volume, v);
  b.play(); assert.ok(!a.paused, 'también si reanuda el sistema'); s.run(5); assert.equal(b.volume, 1); assert.equal(s.deck.tail, null);
  s.deck.pause();
});

test('saltar, volver o cerrar en mitad de la mezcla calla la anterior y deja el volumen bien', () => {
  for (const act of [(s) => s.go(2), (s) => s.go(0), (s) => { s.deck.pause(); s.deck.removeAttribute('src'); }]) {
    const s = setup(); s.seek(93); s.run(3.5); assert.ok(s.fade.mixing);
    act(s); s.run(0.3);
    assert.equal(s.deck.tail, null); assert.ok(s.els.filter((e) => !e.paused).length <= 1); assert.equal(s.deck.element.volume, 1);
    s.deck.pause(); s.fade.tick();
  }
});

test('el volumen del usuario se respeta durante la mezcla, igual que silenciar', () => {
  const s = setup(); s.deck.volume = 0.8; s.seek(93); s.run(4); s.deck.volume = 0.5; s.deck.muted = true;
  assert.ok(s.els.every((e) => e.muted && e.volume <= 0.5)); s.deck.muted = false; s.run(6);
  assert.equal(s.deck.volume, 0.5); assert.equal(s.deck.element.volume, 0.5); s.deck.pause(); s.fade.tick();
});

test('sin siguiente solo baja al final; con la mezcla desactivada no toca nada', () => {
  const last = setup({ songs: ['a'] }); last.seek(97); last.run(0.2); assert.ok(Math.abs(last.deck.element.volume - 0.47) < 0.03); assert.equal(last.els.length, 1);
  const off = setup({ seconds: 0 }); off.seek(97); off.run(1); assert.equal(off.deck.element.volume, 1); assert.equal(off.els.length, 1);
  last.deck.pause(); last.fade.tick();
});

test('cola: peek dice la siguiente sin pasar a ella', () => {
  const q = createQueue(); q.set([{ id: 1 }, { id: 2 }], 1); assert.equal(q.peek().id, 2); assert.equal(q.current().id, 1);
  q.next(); assert.equal(q.peek(), null); q.cycleRepeat(); assert.equal(q.peek().id, 1); q.cycleRepeat(); assert.equal(q.peek(), null);
});
