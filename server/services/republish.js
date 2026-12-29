// Telegram no deja editar mensajes con más de 48 h. Para no perder un archivo que hay que modificar sí o sí (restaurarlo de la
// papelera antes de que se purgue), se vuelve a enviar el mismo documento con el pie nuevo —sin subir los bytes otra vez— y se
// borra el mensaje antiguo. El archivo cambia de id, así que se traslada todo lo que apuntaba al anterior.
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config/index.js';
import { encodePlaylist } from '../telegram/codec.js';

const OWN_IDS = new Set(['folders', 'playlists']); // su msg_id es el de su propio mensaje, no el de un archivo

/** Cambia el id de un archivo en todas las tablas que lo referencian (letras, análisis, escuchas, álbumes de fotos…). */
export function renumber(db, from, to) {
  const tables = db.stmt("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name)
    .filter((t) => /^\w+$/.test(t) && !OWN_IDS.has(t) && db.stmt(`SELECT 1 AS x FROM pragma_table_info('${t}') WHERE name = 'msg_id'`).get());
  db.tx(() => {
    tables.forEach((t) => db.stmt(`UPDATE OR REPLACE ${t} SET msg_id = ? WHERE msg_id = ?`).run(to, from));
    db.stmt("UPDATE shares SET target = ? WHERE kind = 'file' AND target = ?").run(String(to), String(from));
  });
}

/** Devuelve el id nuevo. */
export async function republishFile({ tg, db, playlists, id, caption }) {
  const sent = await tg.resend(id, caption);
  renumber(db, id, sent.id);
  for (const ext of ['jpg', 'nocover']) await fs.rename(path.join(config.thumbsDir, `${id}.${ext}`), path.join(config.thumbsDir, `${sent.id}.${ext}`)).catch(() => {});
  for (const list of playlists.all().filter((p) => p.ids.includes(id))) {
    const ids = list.ids.map((x) => (x === id ? sent.id : x));
    try {
      const msgId = await tg.rewriteText(list.msgId, encodePlaylist({ id: list.id, name: list.name, ids }));
      playlists.upsert({ ...list, msgId, ids });
    } catch (err) { console.warn(`[listas] no se pudo actualizar «${list.name}»: ${err.message}`); }
  }
  // Lo nuevo ya existe y está enlazado: si falla el borrado, solo queda un duplicado en el chat, nunca una pérdida
  await tg.remove([id]).catch((err) => console.warn(`[telegram] no se pudo borrar el mensaje antiguo ${id}: ${err.message}`));
  return sent.id;
}
