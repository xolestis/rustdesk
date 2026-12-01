import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { proveRelayClose } from './relay.mjs';

const base = process.env.LAB_WEB_URL;
const password = process.env.ADMIN_PASSWORD;
const backend = process.env.LAB_BACKEND_URL;
assert.ok(base && password, 'Set LAB_WEB_URL and the ephemeral ADMIN_PASSWORD');
const url = new URL(base);
assert.equal(url.protocol, 'http:');
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname), 'The integration fixture must use loopback');

async function api(path, expected, { method = 'GET', data, token, origin, baseUrl = base } = {}) {
  const headers = {};
  if (data !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  if (origin) headers.origin = origin;
  const response = await fetch(baseUrl + path, {
    method, headers, body: data !== undefined ? JSON.stringify(data) : undefined,
    redirect: 'manual', signal: AbortSignal.timeout(15000),
  });
  assert.ok([expected].flat().includes(response.status),
    `${method} ${path}: HTTP ${response.status}, expected ${expected}`);
  return response.headers.get('content-type')?.includes('application/json')
    ? response.json()
    : response.text();
}

async function login(username, secret) {
  const response = await api('/api/login', 200, {
    method: 'POST', data: { username, password: secret, type: 'account' },
  });
  assert.ok(response.access_token, 'Login token missing');
  return response.access_token;
}

const html = await api('/', 200);
assert.match(html, /Console Sindora/);
assert.match(await api('/logo.svg', 200), /<svg/);
await api('/api/login-options', 200);
await api('/api/servers', 401);
await api('/api/login', 403, { method: 'POST', data: {}, origin: 'https://cross-origin.invalid' });
for (const route of ['custom-client', 'CUSTOM-CLIENT/settings', 'nexus', 'web-client/socket', 'settings/web-client', 'system-update/health', 'update-check']) {
  for (const method of ['GET', 'POST', 'DELETE']) {
    await api('/api/' + route, 403, { method });
  }
}
await api('/custom-client', 404);
await api('/settings/server-management', 404);
await api('/web-client', 404);
console.log('PASS: branded ingress, blocked features and cross-origin mutation');

const token = await login('databk', password);
const calls = { token };
const settings = await api('/api/settings/server-management', 200, calls);
assert.equal(settings.token, '******');
await api('/api/settings/server-management', 400, {
  ...calls, method: 'PUT', data: { url: settings.url },
});
if (backend) {
  for (const route of ['custom-client', 'system-update/health', 'web-client', 'update-check']) {
    await api('/api/' + route, 404, { ...calls, baseUrl: backend });
  }
}
const servers = await api('/api/servers', 200, calls);
assert.equal(servers.data?.find((node) => node.id === 'sindora')?.reachable, true);
assert.equal(servers.data?.find((node) => node.id === 'relay-v5')?.reachable, true);
await api('/api/servers/sindora/services/hbbs/config', 200, calls);
const bans = await api('/api/servers/sindora/bans', 200, calls);
assert.ok(Array.isArray(bans.device_ids));
console.log('PASS: authenticated console, managed HBBS and reachable relay');
const key = servers.data.find((node) => node.id === 'sindora')
  .services.find((service) => service.service === 'hbbs').runtime.public_key;
await proveRelayClose({ api, token, key, host: process.env.LAB_PROBE_RELAY_HOST, port: Number(process.env.LAB_PROBE_RELAY_PORT ?? 21217) });

const username = 'qualification-' + randomBytes(4).toString('hex');
const userPassword = randomBytes(24).toString('hex');
await api('/api/users', 200, {
  ...calls, method: 'POST', data: { name: username, email: username + '@example.invalid', password: userPassword },
});
const restricted = { token: await login(username, userPassword) };
for (const route of ['servers', 'devices/tombstones', 'settings/server-management']) {
  await api('/api/' + route, 403, restricted);
}
console.log('PASS: user without roles denied management and tombstone access');

const id = String(700000000 + Number.parseInt(randomBytes(3).toString('hex'), 16));
const uuid = randomUUID();
const heartbeat = { method: 'POST', data: { id, uuid, ver: 1, modified_at: 0, conns: [] } };
await api('/api/heartbeat', [200, 201], heartbeat);
const devicePath = '/api/devices/' + uuid;
await api(devicePath, 403, { ...restricted, method: 'PATCH', data: { note: 'fixture' } });
async function assertBan(expected) {
  const current = await api('/api/servers/sindora/bans', 200, calls);
  assert.equal(current.device_ids.includes(id), expected);
}
for (const [status, banned] of [['disabled', true], ['enabled', false]]) {
  const result = await api('/api/devices/status', 200, {
    ...calls, method: 'PATCH', data: { guids: [uuid], status },
  });
  assert.equal(result.data?.protocolEnforcement?.enforced, true);
  await assertBan(banned);
}
const deletion = await api(devicePath, 200, { ...calls, method: 'DELETE' });
assert.equal(deletion.protocolEnforcement?.enforced, true);
await assertBan(true);
await api('/api/heartbeat', [200, 201], heartbeat);
await api(devicePath, 404, { ...calls, method: 'PATCH', data: { note: 'device deleted' } });
const list = await api('/api/devices/tombstones', 200, calls);
assert.ok(list.data?.some((device) => device.uuid === uuid && device.banned));
const restore = await api('/api/devices/tombstones/' + uuid + '/restore', 200, { ...calls, method: 'POST' });
assert.equal(restore.protocolEnforcement?.enforced, true);
await assertBan(false);
await api('/api/heartbeat', [200, 201], heartbeat);
await api(devicePath, 200, { ...calls, method: 'PATCH', data: { note: 'restored fixture' } });
console.log('PASS: synthetic heartbeat, RBAC, HBBS ban and tombstone restoration');
