// Ecualizador de 5 bandas y fundido entre canciones, con botón en el reproductor.
import { onAudioReady } from '../../players/audio-hooks.js';
import { addPlayerMenuItem } from '../../players/bar-menu.js';
import { loadSettings, saveSettings } from './settings.js';
import { createEq } from './eq.js';
import { createFader } from './fade.js';
import { createFxPanel } from './panel.js';

let settings = loadSettings();
let panelRef = null;

/** Abre o cierra el panel de sonido (ecualizador y fundido); lo usa también el menú de la pantalla completa. */
export const toggleSoundPanel = () => panelRef?.toggle();

onAudioReady((audio) => {
  const eq = createEq(audio);
  createFader(audio, () => settings.fade);
  const apply = () => { if (settings.eq && !eq.apply(true, settings.gains)) settings = { ...settings, eq: false }; else if (!settings.eq) eq.apply(false, settings.gains); };
  const panel = createFxPanel({
    get: () => settings,
    supported: eq.supported,
    update(patch) { settings = { ...settings, ...patch }; saveSettings(settings); apply(); panel.repaint(); },
    setBand(i, db) { const gains = settings.gains.map((g, k) => (k === i ? db : g)); settings = { ...settings, gains, preset: 'custom' }; saveSettings(settings); apply(); },
  });
  panelRef = panel;
  addPlayerMenuItem({ label: 'Ecualizador y fundido…', icon: 'sliders', run: panel.toggle });
  if (settings.eq) apply();
});
