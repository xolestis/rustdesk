import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';

const origin = process.env.SINDORA_MANAGEMENT_ORIGIN;
const token = process.env.SINDORA_MANAGEMENT_TOKEN;

async function call(path, bearer) {
  return fetch(new URL(path, origin), {
    headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
    redirect: 'error',
    signal: AbortSignal.timeout(3000),
  });
}

async function ready() {
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      const status = await call('/v1/status', token);
      const relays = await call('/v1/relays', token);
      if (status.ok && relays.ok) {
        const body = await status.json();
        const list = await relays.json();
        const relay = (Array.isArray(list) ? list : list.data)?.find(
          (entry) => (entry.id ?? entry.relay_id) === 'relay-v5',
        );
        if (relay) return { body, relay };
      }
    } catch {
      // Native management and relay registration may be starting.
    }
    await pause(1000);
  }
  throw new Error('HBBS management or relay-v5 did not become ready');
}

async function main() {
  assert.match(token, /^[0-9a-f]{64}$/);
  const { body, relay } = await ready();
  for (const bearer of [undefined, '0'.repeat(64)]) {
    const response = await call('/v1/status', bearer);
    assert.ok([401, 403].includes(response.status), 'HBBS management must reject invalid credentials');
  }
  const api = 'http://127.0.0.1:3000';
  const loginOptions = await fetch(api + '/api/login-options');
  assert.equal(loginOptions.status, 200);
  assert.equal((await fetch(api + '/api/servers')).status, 401);
  for (const path of ['custom-client', 'system-update/health', 'update-check', 'web-client']) {
    const response = await fetch(api + '/api/' + path);
    assert.ok([401, 404].includes(response.status), 'Disabled module must reject direct requests');
  }
  console.log('PASS: backend, management authentication and registration of relay-v5');
  console.log(`HBBS ${body.version ?? 'version unavailable'} | relay ${relay.address ?? 'address unavailable'}`);
  if (body.public_key) console.log('Clé publique LAB :', body.public_key);
}

main().catch(({ message }) => {
  console.error(message);
  process.exitCode = 1;
});
