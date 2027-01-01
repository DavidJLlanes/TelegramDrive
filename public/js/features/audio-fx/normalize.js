// Volumen igualado entre canciones con el análisis de cada una (features/music-analysis).
// Sin Web Audio solo se puede bajar (el volumen del elemento no pasa de 1): se bajan las canciones más fuertes que la referencia.
// Si el ecualizador ya usa Web Audio, la ganancia va en el grafo y también sube las flojas (hasta +6 dB).
import { getGraph, webAudioActive } from '../../players/web-audio.js';
import { knownAnalysis, onAnalysis } from '../music-analysis/store.js';

export function createNormalizer(audio, { enabled, currentId }) {
  const apply = () => {
    const a = enabled() ? knownAnalysis(currentId()) : null;
    const gain = a ? 10 ** (a.gain / 20) : 1;
    // Cada canción lleva la suya: al mezclar, la que acaba no cambia de volumen
    if (webAudioActive()) { getGraph(audio).gainOf(audio.element).gain.value = gain; audio.setFactor('norm', null); } else audio.setFactor('norm', Math.min(1, gain));
  };
  // Si el análisis llega con la canción ya avanzada, se deja para la próxima vez: un salto de volumen a mitad molesta más
  onAnalysis((id) => { if (id === currentId() && audio.currentTime < 15) apply(); });
  return { apply };
}
