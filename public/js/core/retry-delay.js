const WAITS = [2000, 5000, 15_000, 30_000];

/** Cuánto esperar (ms) para volver a pedir algo tras `tries` intentos; null si no tiene sentido (el servidor lo rechazó: 4xx). */
export const retryDelay = (err, tries) => (err?.status >= 400 && err.status < 500 && err.status !== 429 ? null : WAITS[Math.min(tries, WAITS.length - 1)]);
