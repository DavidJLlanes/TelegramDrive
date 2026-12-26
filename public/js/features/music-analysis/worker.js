// Worker de análisis: el cálculo (unos cientos de ms) no bloquea la interfaz ni la música.
import { analyze } from './core.js';

self.onmessage = (e) => {
  const { id, channels, sampleRate } = e.data;
  try { self.postMessage({ id, result: analyze(channels, sampleRate) }); } catch (err) { self.postMessage({ id, error: String(err?.message ?? err) }); }
};
