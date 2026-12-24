import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

// Cada proceso arranca con su configuración, como el servicio real antes y después de cambiar la contraseña.
const run = (hash, code) => execFileSync(process.execPath, ['--input-type=module', '-e', `
  const { issueSession, isAuthenticated } = await import(${JSON.stringify(new URL('../server/middleware/auth.js', import.meta.url).href)});
  ${code}`], { env: { ...process.env, SESSION_SECRET: 's'.repeat(64), APP_PASSWORD_HASH: hash, DATA_DIR: '/tmp/tgd-sesion-inexistente' }, encoding: 'utf8' });
const issue = (hash) => run(hash, 'issueSession({ cookie: (n, v) => process.stdout.write(`${n}=${v}`) }, true);');
const check = (hash, cookie) => run(hash, `process.stdout.write(String(isAuthenticated({ headers: { cookie: ${JSON.stringify(cookie)} } })));`);

test('cambiar la contraseña invalida las sesiones abiertas; reiniciar sin cambiarla, no', () => {
  const cookie = issue('sal:uno');
  assert.equal(check('sal:uno', cookie), 'true');
  assert.equal(check('sal:dos', cookie), 'false');
});
