import fs from 'node:fs';
import bigInt from 'big-integer';
import telegram from 'telegram';
import sessions from 'telegram/sessions/index.js';
import { CustomFile } from 'telegram/client/uploads.js';
import { TAG } from './codec.js';
import { config } from '../config/index.js';
import { HttpError } from '../utils/errors.js';
import { createFloodGate } from './flood-gate.js';
import { readHistory, findChatProblem } from './history.js';

const { TelegramClient, Api } = telegram;
const { StringSession } = sessions;
const CHUNK = 512 * 1024;
const MESSAGE_TTL = 10 * 60 * 1000;
const MAX_CACHED = 2000;
const NO_THUMB_TTL = 15 * 1000; // Telegram genera las miniaturas tras subir el archivo: no se guarda mucho tiempo un mensaje que aún no las tiene

/** Envoltorio fino sobre GramJS: todo el contacto con MTProto vive aquí. */
export class TelegramService {
  constructor() {
    this.client = null;
    this.chat = TelegramService.parseChat(config.telegram.chat);
    this.messageCache = new Map();
    this.guard = createFloodGate();
    this.touched = null; // Set con los ids que la app escribe mientras se lee el chat (services/sync.js)
  }

  /** "me", "@usuario" o el ID numérico de un grupo o canal (-100…). */
  static parseChat(value) {
    const chat = String(value).trim();
    return /^-?\d+$/.test(chat) ? Number(chat) : chat;
  }

  static readSession() {
    return fs.existsSync(config.sessionFile) ? fs.readFileSync(config.sessionFile, 'utf8').trim() : '';
  }

  async connect() {
    const session = TelegramService.readSession();
    if (!session) throw new Error('No hay sesión de Telegram. Ejecuta "npm run login".');
    this.client = new TelegramClient(
      new StringSession(session),
      config.telegram.apiId,
      config.telegram.apiHash,
      { connectionRetries: 10, requestRetries: 5, autoReconnect: true },
    );
    this.client.setLogLevel('error');
    await this.client.connect();
    if (!(await this.client.checkAuthorization())) {
      throw new Error('La sesión de Telegram ya no es válida. Ejecuta "npm run login".');
    }
    await this.#prepare(this.chat, 'TG_CHAT');
  }

  /** GramJS solo reconoce un grupo por su ID si ya conoce el chat: se cargan los diálogos una vez. */
  async #prepare(chat, label) {
    if (typeof chat !== 'number') return;
    await this.client.getDialogs({ limit: 500 });
    await this.client.getInputEntity(chat).catch(() => {
      throw new Error(`${label}=${chat}: no encuentro ese grupo en tu cuenta. Revisa el ID con "npm run chats".`);
    });
  }

  /** Vista del mismo cliente sobre otro chat (copias de seguridad, migración): mismos métodos, otro destino. */
  async forChat(chat, label = 'chat') {
    const target = TelegramService.parseChat(chat);
    await this.#prepare(target, label);
    const view = Object.create(this);
    view.chat = target;
    view.messageCache = new Map();
    return view;
  }

  /** Copia mensajes (con su archivo y pie) a la vista `target`, sin marca de reenviado. Devuelve los nuevos, en el mismo orden. */
  async forwardTo(target, ids) {
    const out = [];
    for (let i = 0; i < ids.length; i += 100) {
      const sent = await this.client.forwardMessages(target.chat, { messages: ids.slice(i, i + 100), fromPeer: this.chat, dropAuthor: true });
      out.push(...[sent].flat());
    }
    return out;
  }

  /** Comprobación ligera de conexión y sesión (para el control de salud). */
  async ping() {
    if (!this.client?.connected) await this.client?.connect();
    await this.client.getMe();
  }

  /** Motivo por el que el grupo ya no sirve para guardar ('' si está bien). */
  chatProblem() { return findChatProblem(this.client, this.chat); }

  get connected() {
    return Boolean(this.client?.connected);
  }

  /** Todos los mensajes de la app leyendo el historial, del más nuevo al más antiguo. Es lo que usa la sincronización: el
   *  buscador de Telegram (iterTagged) puede dejarse mensajes, sobre todo los más antiguos cuando hay miles. */
  async *iterAll({ minId = 0 } = {}) {
    yield* readHistory(this.client, this.chat, minId);
  }

  /** De esos ids, los mensajes que siguen existiendo en el chat (pregunta directa por id, sin búsquedas). */
  async existing(ids) {
    const out = [];
    for (let i = 0; i < ids.length; i += 100) {
      out.push(...(await this.client.getMessages(this.chat, { ids: ids.slice(i, i + 100) })).filter((m) => m?.id && m.className !== 'MessageEmpty'));
    }
    return out;
  }

  /** Mensajes etiquetados según el buscador de Telegram, del más nuevo al más antiguo. `minId` > 0 limita a los posteriores (sync incremental). */
  async *iterTagged({ minId = 0, tag = TAG } = {}) {
    for await (const message of this.client.iterMessages(this.chat, { search: tag, minId })) yield message;
  }

  async sendText(text) {
    const message = await this.guard('text', () => this.client.sendMessage(this.chat, { message: text }));
    this.touched?.add(message.id);
    return message;
  }

  async sendFile({ path, name, size, caption, onProgress }) {
    return this.guard('file', () => this.client.sendFile(this.chat, {
      file: new CustomFile(name, size, path),
      caption,
      forceDocument: true,
      workers: 4,
      progressCallback: onProgress ? (p) => onProgress(Number(p)) : undefined,
    }));
  }

  /** Vuelve a enviar el documento de un mensaje con otro pie (Telegram reutiliza el archivo: no se suben los bytes). */
  async resend(id, caption) {
    const old = await this.getMessage(id, { fresh: true });
    const message = await this.guard('file', () => this.client.sendFile(this.chat, { file: old.media, caption, forceDocument: true }));
    this.touched?.add(message.id);
    return message;
  }

  async editText(id, text) {
    try {
      await this.guard('edit', () => this.client.editMessage(this.chat, { message: id, text }));
    } catch (err) {
      if (!/MESSAGE_EDIT_TIME_EXPIRED/.test(String(err?.errorMessage || err?.message || ''))) throw err;
      const expired = new HttpError(409, 'Telegram no permite modificar este elemento: lleva más de 48 horas en el chat de almacenamiento');
      expired.editExpired = true; expired.code = 'EDIT_EXPIRED';
      throw expired;
    }
    this.touched?.add(id);
    this.messageCache.delete(id);
  }

  /** Como editText, pero si Telegram ya no deja editar (48 h) publica un mensaje nuevo y borra el antiguo. Devuelve el id vigente. */
  async rewriteText(id, text) {
    if (id <= 0) return (await this.sendText(text)).id; // carpeta reconstruida (services/folder-rescue.js): aún no tenía mensaje
    try {
      await this.editText(id, text);
      return id;
    } catch (err) {
      if (!err.editExpired) throw err;
      const sent = await this.sendText(text);
      // El nuevo ya existe: si falla el borrado del antiguo, se conserva el nuevo igualmente (quedaría un mensaje huérfano, no un estado inconsistente).
      await this.remove([id]).catch((e) => console.warn(`[telegram] no se pudo borrar el mensaje antiguo ${id}: ${e.message}`));
      return sent.id;
    }
  }

  async remove(all) {
    const ids = all.filter((id) => id > 0);
    for (let i = 0; i < ids.length; i += 100) {
      const some = ids.slice(i, i + 100);
      await this.guard('delete', () => this.client.deleteMessages(this.chat, some, { revoke: true }));
      some.forEach((id) => this.touched?.add(id));
    }
    ids.forEach((id) => this.messageCache.delete(id));
  }

  /** `fresh`: ignora la caché (para volver a mirar si Telegram ya generó la miniatura). */
  async getMessage(id, { fresh = false } = {}) {
    const hit = this.messageCache.get(id);
    if (!fresh && hit && Date.now() - hit.at < (hit.message.media.document?.thumbs?.length ? MESSAGE_TTL : NO_THUMB_TTL)) return hit.message;
    const [message] = await this.client.getMessages(this.chat, { ids: [id] });
    if (!message?.media) throw new HttpError(404, 'El archivo ya no existe en Telegram');
    this.messageCache.delete(id); this.messageCache.set(id, { message, at: Date.now() });
    if (this.messageCache.size > MAX_CACHED) this.messageCache.delete(this.messageCache.keys().next().value); // el más antiguo: no crece sin límite
    return message;
  }

  /** Itera bytes [start, end] del documento, alineando las peticiones a 512 KB. */
  async *readRange(message, start, end) {
    const size = Number(message.media.document.size);
    const aligned = start - (start % CHUNK);
    const iterator = this.client.iterDownload({
      file: message.media,
      offset: bigInt(aligned),
      requestSize: CHUNK,
      fileSize: bigInt(size),
      limit: Math.ceil((end + 1 - aligned) / CHUNK),
    });
    let position = aligned;
    try {
      for await (const chunk of iterator) {
        const from = Math.max(start - position, 0);
        const to = Math.min(end + 1 - position, chunk.length);
        if (to > from) yield chunk.subarray(from, to);
        position += chunk.length;
        if (position > end) break;
      }
    } finally {
      await iterator.return?.();
    }
  }

  async downloadThumb(message) {
    const thumbs = message.media?.document?.thumbs;
    if (!thumbs?.length) return null;
    const sized = thumbs.filter((t) => t instanceof Api.PhotoSize);
    const thumb = sized.length ? sized[sized.length - 1] : thumbs[thumbs.length - 1];
    const data = await this.client.downloadMedia(message, { thumb });
    return Buffer.isBuffer(data) ? data : null;
  }

  async disconnect() {
    await this.client?.disconnect();
  }
}
