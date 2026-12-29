import { randomBytes } from 'node:crypto';

const TTL = 10 * 60_000;

/** Selecciones para descargar en ZIP: miles de ids no caben en una dirección, así que se guardan un rato y la URL lleva una clave. */
export function createZipTickets(now = Date.now) {
  const tickets = new Map();
  return {
    create(ids) {
      for (const [k, t] of tickets) if (t.until < now()) tickets.delete(k);
      const key = randomBytes(18).toString('base64url');
      tickets.set(key, { ids, until: now() + TTL });
      return key;
    },
    ids: (key) => { const t = tickets.get(String(key)); return t && t.until >= now() ? t.ids : null; },
  };
}
