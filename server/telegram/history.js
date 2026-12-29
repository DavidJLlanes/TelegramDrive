// Lectura del historial del chat de almacenamiento y estado del grupo.
import bigInt from 'big-integer';
import telegram from 'telegram';
import { TAG } from './codec.js';

const { Api } = telegram;
const PAGE = 100;
const PAUSE_MS = 700;

/** Mensajes de la app, del más nuevo al más antiguo. Página a página hasta que llegue una vacía: la librería da por terminada la
 *  lectura con la primera página incompleta. */
export async function* readHistory(client, chat, minId = 0) {
  for (let offsetId = 0, page = 0; ; page += 1) {
    const messages = (await client.getMessages(chat, { limit: PAGE, offsetId, minId })).filter((m) => m?.id);
    if (!messages.length) return;
    for (const message of messages) if (message.message?.startsWith(TAG)) yield message;
    const next = Math.min(...messages.map((m) => m.id));
    if (offsetId && next >= offsetId) return;
    offsetId = next;
    if (page > 10) await new Promise((r) => setTimeout(r, PAUSE_MS)); // lecturas largas: sin prisas, para no topar con FLOOD_WAIT
  }
}

/** Un grupo normal pasa a supergrupo (chat e ids nuevos) al cambiar algunos ajustes, y el antiguo queda de solo lectura: hay que
 *  avisar enseguida, porque nada nuevo se podría guardar. */
export async function findChatProblem(client, chat) {
  if (typeof chat !== 'number' || chat >= 0 || String(chat).startsWith('-100')) return '';
  const { chats } = await client.invoke(new Api.messages.GetChats({ id: [bigInt(-chat)] }));
  const found = chats?.[0];
  if (found?.migratedTo) return 'El grupo donde se guardan tus archivos se ha convertido en supergrupo y ya no admite cambios. No borres nada: hay que migrar la aplicación al grupo nuevo.';
  if (found?.deactivated || found?.left || found?.className === 'ChatForbidden') return 'Ya no tienes acceso al grupo de Telegram donde se guardan tus archivos.';
  return '';
}
