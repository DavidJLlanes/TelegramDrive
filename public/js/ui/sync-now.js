import { api } from '../core/api.js';
import { watchSync } from '../core/drive.js';
import { toast, toastError } from './toast.js';

/** Relee todo Telegram en segundo plano (la app se actualiza sola al terminar). */
export async function syncNow() {
  try { await api.refresh(); toast('Sincronizando con Telegram…'); watchSync(); } catch (e) { toastError(e); }
}
