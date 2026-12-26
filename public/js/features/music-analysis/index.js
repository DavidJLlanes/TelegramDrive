// Análisis de la música que suena: BPM, tonalidad y volumen (para igualarlo), y registro de escuchas para las estadísticas.
import { appState, watch } from '../../core/store.js';
import { onAudioReady } from '../../players/audio-hooks.js';
import { queueTracks } from '../../players/audio-player.js';
import { insightsApi } from './api.js';
import { knownAnalysis, rememberAnalysis } from './store.js';
import { measure, canMeasure } from './measure.js';
import { createPlayCounter } from './plays.js';

const current = () => queueTracks().find((f) => f.id === appState.get().playingId) ?? null;

/** Lo sabido de la canción: aquí, si no en el servidor, y si nadie la ha medido aún, se mide al reproducirla. */
async function follow(file, signal) {
  const local = knownAnalysis(file.id);
  if (local?.measured) return;
  const remote = await insightsApi.analysis(file.id).catch(() => null);
  if (signal.aborted) return;
  if (remote) rememberAnalysis(file.id, remote);
  if (!remote?.measured && canMeasure(file)) await measure(file, signal);
}

onAudioReady((audio, bar) => {
  let lastId = null;
  let controller = null;
  const counter = createPlayCounter(audio, (id) => insightsApi.play(id));
  watch(appState, bar, (s) => {
    if (s.playingId === lastId) return;
    lastId = s.playingId;
    controller?.abort();
    counter.reset(s.playingId);
    const file = current();
    if (!file) return;
    controller = new AbortController();
    follow(file, controller.signal);
  });
});
