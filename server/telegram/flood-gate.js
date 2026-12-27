// Esperas de Telegram (FLOOD_WAIT): mientras dura una, no se vuelve a llamar a esa operación. Insistir solo alarga la espera
// y, en los archivos, obligaría a subirlos enteros para que luego los rechace.
export function createFloodGate(now = Date.now) {
  const until = new Map(); // operación → momento en que se puede volver a usar
  return async function guard(kind, fn) {
    const left = (until.get(kind) ?? 0) - now();
    if (left > 0) throw Object.assign(new Error('Telegram pide esperar'), { errorMessage: 'FLOOD', seconds: Math.ceil(left / 1000) });
    try { return await fn(); } catch (err) {
      if (err?.errorMessage?.startsWith?.('FLOOD') && err.seconds > 0) until.set(kind, now() + err.seconds * 1000);
      throw err;
    }
  };
}
