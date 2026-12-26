// Sonido: ecualizador de 5 bandas, mezcla entre canciones y volumen igualado, con su panel en el reproductor.
import { appState, watch } from '../../core/store.js';
import { onAudioReady } from '../../players/audio-hooks.js';
import { audioControls } from '../../players/audio-player.js';
import { addPlayerMenuItem } from '../../players/bar-menu.js';
import { loadSettings, saveSettings } from './settings.js';
import { createEq } from './eq.js';
import { createMixer, volumeWritable } from './mixer.js';
import { createCrossfade } from './crossfade.js';
import { createNormalizer } from './normalize.js';
import { createFxPanel } from './panel.js';

let settings = loadSettings();
let panelRef = null;

/** Abre o cierra el panel de sonido; lo usa también el menú de la pantalla completa. */
export const toggleSoundPanel = () => panelRef?.toggle();

const canMix = volumeWritable();

onAudioReady((audio, bar) => {
  const eq = createEq(audio);
  const mixer = createMixer(audio);
  createCrossfade(audio, mixer, { seconds: () => settings.fade, supported: canMix, hasNext: audioControls.hasNext, mixNext: audioControls.mixNext });
  const norm = createNormalizer(audio, mixer, { enabled: () => settings.normalize, currentId: () => appState.get().playingId });
  let playing = null;
  watch(appState, bar, (s) => { if (s.playingId !== playing) { playing = s.playingId; norm.apply(); } });
  const apply = () => { if (settings.eq && !eq.apply(true, settings.gains)) settings = { ...settings, eq: false }; else if (!settings.eq) eq.apply(false, settings.gains); };
  const panel = createFxPanel({
    get: () => settings,
    supported: eq.supported,
    canMix,
    update(patch) { settings = { ...settings, ...patch }; saveSettings(settings); apply(); norm.apply(); panel.repaint(); },
    setBand(i, db) { const gains = settings.gains.map((g, k) => (k === i ? db : g)); settings = { ...settings, gains, preset: 'custom' }; saveSettings(settings); apply(); },
  });
  panelRef = panel;
  addPlayerMenuItem({ label: 'Sonido: ecualizador y mezcla…', icon: 'sliders', run: panel.toggle });
  if (settings.eq) apply();
  // Con el ecualizador encendido, el igualado pasa a ir por Web Audio (y puede subir las canciones flojas)
  norm.apply();
});
