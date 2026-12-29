// Lectura del historial con un cliente simulado que se comporta como Telegram: páginas incompletas y mensajes ajenos.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.TG_CHAT = '-123';
const { TelegramService } = await import('../server/telegram/service.js');

test('una página incompleta no termina la lectura; solo una vacía', async () => {
  const all = Array.from({ length: 640 }, (_, i) => ({ id: 1000 - i, message: i % 5 ? `#tgdrive {"n":${i}}` : 'hola' }));
  const tg = new TelegramService(); let calls = 0;
  tg.client = { getMessages: async (_chat, { limit, offsetId, minId }) => { calls += 1; return all.filter((m) => (!offsetId || m.id < offsetId) && m.id > minId).slice(0, calls % 2 ? limit : 37); } };
  const read = async (o) => { const out = []; for await (const m of tg.iterAll(o)) out.push(m.id); return out; };
  assert.deepEqual(await read(), all.filter((m) => m.message.startsWith('#tgdrive')).map((m) => m.id));
  assert.ok((await read({ minId: 990 })).every((id) => id > 990));
});

test('al pedir esperar, las ediciones no insisten', async () => {
  const tg = new TelegramService(); let hits = 0;
  tg.client = { editMessage: async () => { hits += 1; throw Object.assign(new Error('x'), { errorMessage: 'FLOOD', seconds: 30 }); } };
  await assert.rejects(tg.editText(1, 'a')); await assert.rejects(tg.editText(2, 'b'), (e) => e.seconds > 0);
  assert.equal(hits, 1);
});
