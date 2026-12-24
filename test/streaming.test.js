import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { makeHarness } from './helpers/harness.js';

let h; let file; let url; let token;
let reads = { started: 0, finished: 0, bytes: 0 };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

before(async () => {
  h = await makeHarness();
  await h.login();
  file = h.tg.addFile({ folder: 'root', name: 'v.mp4', size: 64 * 1024 * 1024 });
  await h.call('POST', '/api/refresh');
  await h.waitSync();
  h.tg.readRange = async function* slow(_message, start, end) {
    reads.started += 1;
    try {
      for (let at = start; at <= end; at += 524288) { const n = Math.min(524288, end - at + 1); reads.bytes += n; yield Buffer.alloc(n); }
    } finally { reads.finished += 1; }
  };
  token = (await h.call('POST', '/api/shares', { kind: 'file', target: file.id })).json.token;
  url = `${h.base}/share/${token}`;
});
after(() => h.close());

test('si el receptor se va mientras se espera para enviar más, la lectura de Telegram se cierra', async () => {
  reads = { started: 0, finished: 0, bytes: 0 };
  await Promise.all(Array.from({ length: 5 }, () => new Promise((resolve) => {
    const req = http.get(url, (res) => { res.pause(); setTimeout(() => { req.destroy(); resolve(); }, 150); });
    req.on('error', () => {});
  })));
  for (let i = 0; i < 40 && reads.finished < 5; i += 1) await wait(25);
  assert.deepEqual([reads.started, reads.finished], [5, 5]);
});

test('HEAD devuelve las cabeceras sin leer nada de Telegram ni gastar cupo', async () => {
  reads = { started: 0, finished: 0, bytes: 0 };
  await h.call('PUT', `/api/shares/${token}/policy`, { maxDownloads: 1 });
  const res = await fetch(url, { method: 'HEAD' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-length'), String(64 * 1024 * 1024));
  const zip = (await h.call('POST', '/api/shares', { kind: 'folder', target: '/' })).json;
  assert.equal((await fetch(`${h.base}/share/${zip.token}`, { method: 'HEAD' })).status, 200);
  await wait(50);
  assert.equal(reads.started, 0);
});

test('un orden inventado se rechaza en vez de provocar un error interno', async () => {
  for (const sort of ['__proto__', 'constructor', 'x']) assert.equal((await h.call('GET', `/api/list?path=/&sort=${sort}`)).res.status, 400);
});
