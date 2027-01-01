// Reproductor de dos platos. Para el resto de la aplicación es UN elemento de audio (mismas propiedades, métodos y eventos); por dentro hay
// dos <audio>: el que suena y otro donde se deja cargada la siguiente canción. Así cada canción suena entera en su plato, sin recolocarla,
// y al mezclar la que acaba sigue en el suyo («cola») mientras la nueva ya es la principal. El segundo plato solo se crea si se usa.
const FORWARDED = ['loadstart', 'loadedmetadata', 'durationchange', 'canplay', 'play', 'playing', 'pause', 'waiting', 'stalled', 'timeupdate', 'seeking', 'seeked', 'ended', 'emptied', 'error', 'ratechange'];
const HAVE_METADATA = 1;

export class Deck extends EventTarget {
  #make; #all = []; #main; #cued = null; #tail = null; #volume = 1; #muted = false; #turn = 0; #factors = new Map(); #watchers = [];

  constructor(make = () => new Audio()) { super(); this.#make = make; this.#main = this.#add(); this.#main.preload = 'metadata'; }

  #add() {
    const el = this.#make();
    this.#factors.set(el, new Map());
    this.#all.push(el);
    for (const type of FORWARDED) el.addEventListener(type, () => this.#on(el, type));
    this.#watchers.forEach((fn) => fn(el));
    return el;
  }

  #on(el, type) {
    if (el === this.#main) {
      // Si el sistema pausa o reanuda (llamada, Bluetooth, botón…), la cola de la mezcla va detrás
      if (type === 'pause') this.#tail?.pause();
      if (type === 'play' && this.#tail && !this.#tail.ended) this.#tail.play().catch(() => {});
      this.dispatchEvent(new Event(type));
    } else if (el === this.#tail && (type === 'ended' || type === 'error')) this.dropTail();
    else if (el === this.#cued?.el && type === 'error') { this.#cued.failed = true; }
  }

  #unload(el) { el.pause(); el.removeAttribute('src'); el.load(); this.#factors.get(el).clear(); }
  #apply(el) {
    let v = this.#volume;
    this.#factors.get(el).forEach((f) => { v *= f; });
    v = Math.max(0, Math.min(1, v));
    if (el.volume !== v) el.volume = v; // en iPhone es de solo lectura: no hace nada
    if (el.muted !== this.#muted) el.muted = this.#muted;
  }

  /** Pone en primer plano el plato preparado. Con `keep`, el que sonaba sigue sonando como cola. */
  #promote(keep) {
    const old = this.#main;
    const el = this.#cued.el;
    this.dropTail();
    this.#cued = null;
    this.#turn += 1;
    this.#main = el;
    if (keep) this.#tail = old; else this.#unload(old);
    this.#apply(el);
    // Ya estaba cargado: quien escucha el reproductor recibe ahora los avisos que se perdió (tras terminar el cambio de canción)
    queueMicrotask(() => {
      if (this.#main !== el) return;
      for (const type of ['emptied', 'loadstart', ...(el.readyState > 0 ? ['durationchange', 'loadedmetadata'] : [])]) this.dispatchEvent(new Event(type));
      if (el.error) this.dispatchEvent(new Event('error'));
    });
  }

  // ---- Dos platos ----
  /** Deja cargada `url` en el otro plato (sin sonar). Repetirlo con la misma no hace nada. */
  cue(url) {
    if (this.#cued?.url === url || this.#tail) return;
    this.uncue();
    const el = this.#all.find((e) => e !== this.#main) ?? this.#add();
    this.#cued = { el, url, failed: false };
    el.preload = 'auto';
    this.#apply(el);
    el.src = url;
  }
  uncue() { const el = this.#cued?.el; this.#cued = null; if (el) this.#unload(el); }
  /** ¿Está `url` abierta y lista para empezar? (Con datos móviles el navegador puede no cargar más hasta que suena.) */
  ready(url) { return this.#cued?.url === url && !this.#cued.failed && this.#cued.el.readyState >= HAVE_METADATA; }
  /** Pasa a `url` dejando que la actual termine en su plato. False si no estaba preparada. */
  mixTo(url) { if (!this.ready(url)) return false; this.#promote(true); return true; }
  get tail() { return this.#tail; }
  dropTail() { const el = this.#tail; this.#tail = null; if (el) this.#unload(el); }

  /** Factor de volumen (0–1; null lo quita) de la canción actual o, con `el`, de otro plato. El volumen del usuario no se toca. */
  setFactor(name, value, el = this.#main) {
    const own = this.#factors.get(el);
    if (value === null || value === undefined || value >= 0.999) own.delete(name); else own.set(name, Math.max(0, value));
    this.#apply(el);
  }

  /** Cambia con cada canción (el mismo <audio> se reutiliza). */
  get turn() { return this.#turn; }
  /** El <audio> que suena ahora, y aviso con cada <audio> que exista (los enlaza Web Audio). */
  get element() { return this.#main; }
  eachElement(fn) { this.#watchers.push(fn); this.#all.forEach(fn); }

  // ---- Como un <audio> ----
  get src() { return this.#main.src; }
  set src(url) {
    if (this.#cued?.url === url && !this.#cued.failed) { this.#promote(false); return; } // ya estaba cargada: empieza al instante
    this.dropTail(); this.uncue(); this.#turn += 1;
    this.#factors.get(this.#main).clear(); this.#apply(this.#main);
    this.#main.src = url;
  }
  removeAttribute(name) { if (name === 'src') { this.dropTail(); this.uncue(); this.#turn += 1; this.setFactor('xfade', null); this.setFactor('fade', null); } this.#main.removeAttribute(name); }
  load() { this.#main.load(); }
  play() { return this.#main.play(); }
  pause() { this.#tail?.pause(); this.#main.pause(); }
  get paused() { return this.#main.paused; }
  get ended() { return this.#main.ended; }
  get seeking() { return this.#main.seeking; }
  get duration() { return this.#main.duration; }
  get readyState() { return this.#main.readyState; }
  get error() { return this.#main.error; }
  get buffered() { return this.#main.buffered; }
  get playbackRate() { return this.#main.playbackRate; }
  get currentTime() { return this.#main.currentTime; }
  set currentTime(t) { this.#main.currentTime = t; }
  get volume() { return this.#volume; }
  set volume(v) { this.#volume = Math.max(0, Math.min(1, v)); this.#changed(); }
  get muted() { return this.#muted; }
  set muted(v) { this.#muted = Boolean(v); this.#changed(); }
  #changed() { this.#all.forEach((el) => this.#apply(el)); this.dispatchEvent(new Event('volumechange')); }
}
