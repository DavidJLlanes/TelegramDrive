import { HttpError } from '../utils/errors.js';

export const notFoundHandler = (_req, _res, next) => next(new HttpError(404, 'No encontrado'));

/** Espera impuesta por Telegram (FLOOD_WAIT): 429 con los segundos que faltan, para que el cliente siga solo al terminar. */
export function floodWait(err) {
  const seconds = Math.ceil(Number(err?.seconds));
  if (!err?.errorMessage?.startsWith?.('FLOOD') || !(seconds > 0)) return null;
  const wait = seconds < 90 ? `${seconds} segundos` : `${Math.ceil(seconds / 60)} minutos`;
  return { error: `Telegram pide esperar ${wait}: se han enviado demasiadas cosas seguidas`, code: 'FLOOD_WAIT', retryAfter: seconds };
}

export function errorHandler(err, req, res, _next) {
  const status = err.status || (err.errorMessage?.startsWith('FLOOD') ? 429 : 500);
  if (status >= 500 && !err.expose) console.error(`[error] ${req.method} ${req.originalUrl}:`, err);
  if (res.headersSent) return res.destroy();
  const flood = floodWait(err);
  if (flood) return res.status(429).set('Retry-After', String(flood.retryAfter)).json(flood);
  const message = status >= 500 && !err.expose ? 'Error interno del servidor' : err.message; // `expose`: fallo esperado de un servicio externo, con mensaje pensado para el usuario
  return res.status(status).json(err.code && status < 500 ? { error: message, code: err.code } : { error: message });
}
