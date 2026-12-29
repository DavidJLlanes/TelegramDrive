import fs from 'node:fs';
import path from 'node:path';
import { assertRuntimeConfig, config, ensureDirs } from './config/index.js';
import { openDatabase } from './db/database.js';
import { TelegramService } from './telegram/service.js';
import { Catalog } from './services/catalog.js';
import { createApp } from './app.js';
import { bootFeatures } from './features/index.js';
import { scheduleIndexCopies } from './services/index-copy.js';

process.on('unhandledRejection', (err) => console.error('[error] promesa sin capturar:', err));
assertRuntimeConfig();
ensureDirs();
for (const leftover of fs.readdirSync(config.tmpDir)) {
  if (leftover === 'direct-transfers') continue; // los parciales HTTPS deben sobrevivir al reinicio
  fs.rmSync(path.join(config.tmpDir, leftover), { recursive: true, force: true });
}

const db = openDatabase(config.dbFile);
console.log(`[db] ${config.dbFile} (${db.driver})`);
const tg = new TelegramService();
const catalog = new Catalog(tg, db);
const features = bootFeatures({ db, tg, catalog });
await tg.connect();
console.log('[telegram] conectado');
catalog.health.start();
features.start();
catalog.startSync(); // incremental si ya hay índice; completa la primera vez
const stopCopies = scheduleIndexCopies(db);
const purge = () => (catalog.syncer.state.running ? Promise.resolve({ deleted: 0 }) : catalog.trash.purge()).then((r) => r.deleted && console.log(`[papelera] ${r.deleted} elementos eliminados definitivamente`)).catch((e) => console.warn('[papelera]', e.message));
setTimeout(purge, 60_000).unref();
setInterval(purge, 6 * 3600_000).unref();

const server = createApp({ tg, catalog, features }).listen(config.port, config.host, () => {
  console.log(`[http] http://${config.host}:${config.port}  (base ${config.basePath})`);
});
server.requestTimeout = 0;      // subidas/streams largos
server.headersTimeout = 65_000;

async function shutdown() {
  server.close();
  features.stop(); stopCopies();
  await tg.disconnect().catch(() => {});
  db.close();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
