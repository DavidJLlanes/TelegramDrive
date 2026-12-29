import fs from 'node:fs';
import { config } from '../config/index.js';

const GB = 1024 ** 3;
export const LOW = 1.5 * GB;   // por debajo se avisa y se dejan de guardar copias prescindibles
export const RESERVE = 0.5 * GB; // siempre libre para la base de datos
let memo = { at: 0, free: Infinity };

/** Bytes libres en el disco de datos (se mira como mucho cada 10 s). Infinity si no se puede saber. */
export function freeBytes(now = Date.now()) {
  if (now - memo.at > 10_000) {
    let free = Infinity;
    try { const s = fs.statfsSync(config.dataDir); free = s.bavail * s.bsize; } catch { /* sistema sin statfs */ }
    memo = { at: now, free };
  }
  return memo.free;
}
/** Para pruebas. */
export const setFreeBytes = (free) => { memo = { at: free === null ? 0 : Date.now() + 1e9, free: free ?? Infinity }; };
export const roomFor = (bytes) => freeBytes() - bytes > RESERVE;
