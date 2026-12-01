import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { atomicJson, jsonFile, optionalFile } from './io.mjs';
import { observations } from './logs.mjs';
import { onlineRequest, portOpen, validId } from './native.mjs';

const port = (key, fallback) => {
  const value = Number(process.env[key] ?? fallback);
  if (!Number.isInteger(value) || value <= 0 || value > 65535) throw Error('Invalid collector port');
  return value;
};
const folder = process.env.V6_INPUT_DIR ?? '/input';
const logFolder = process.env.V6_LOG_DIR ?? folder;
const destination = process.env.V6_SNAPSHOT ?? '/state/snapshot.json';
const hbbs = process.env.V6_HBBS_HOST ?? 'hbbs-oss';
const hbbr = process.env.V6_HBBR_HOST ?? 'hbbr-oss';
const natPort = port('V6_NAT_PORT', 21115);
const idPort = port('V6_ID_PORT', 21116);
const relayPort = port('V6_RELAY_PORT', 21117);
const interval = Number(process.env.V6_INTERVAL_MS ?? 30000);
if (!Number.isInteger(interval) || interval < 5000 || interval > 180000) throw Error('Invalid collector interval');

const previous = () => {
  try { return optionalFile(destination, path => jsonFile(path, 8_000_000)) ?? {}; }
  catch { return {}; }
};

function registry() {
  const result = jsonFile(join(folder, 'registry.json'));
  if (result.version !== 1 || !Array.isArray(result.ids) || result.ids.length > 20000 ||
      !result.ids.every(validId) || new Set(result.ids).size !== result.ids.length ||
      !Number.isSafeInteger(result.total) || !Number.isSafeInteger(result.excluded) ||
      result.excluded < 0 || result.total < result.ids.length + result.excluded ||
      !Number.isFinite(Date.parse(result.sampledAt)) || Date.parse(result.sampledAt) > Date.now() + 5000)
    throw Error('Invalid registry projection');
  return result;
}

const now = () => new Date().toISOString();
const event = (source, kind, label, device) => ({ id: randomUUID(), source, kind, at: now(), label, ...(device ? { device } : {}) });

async function collect() {
  const old = previous();
  const previousPeers = new Map((old.peers ?? []).map(peer => [peer.id, peer]));
  let projection;
  try { projection = registry(); } catch { projection = undefined; }
  const peers = projection ? projection.ids.map(id => previousPeers.get(id) ?? { id }) : [...previousPeers.values()];
  const start = peers.length ? (old.cursor ?? 0) % peers.length : 0;
  const events = [];
  const cap = Math.min(256, peers.length);
  for (let offset = 0; offset < cap; offset += 32) {
    const indexes = Array.from({ length: Math.min(32, cap - offset) }, (_, n) => (start + offset + n) % peers.length);
    const ids = indexes.map(i => peers[i].id);
    let results;
    try { results = await onlineRequest(hbbs, natPort, ids); }
    catch { results = ids.map(() => null); }
    indexes.forEach((i, j) => {
      const peer = peers[i];
      const online = results[j];
      if (peer.online !== undefined && peer.online !== null && online !== null && peer.online !== online)
        events.push(event('online-request', 'presence', online ? 'Pair en ligne' : 'Pair hors ligne', peer.id));
      peers[i] = { id: peer.id, online, checkedAt: now() };
    });
    if (offset + 32 < cap) await pause(250);
  }
  const services = await Promise.all([
    ['hbbs', 'Test NAT et présence', hbbs, natPort],
    ['hbbs', 'Signalisation TCP', hbbs, idPort],
    ['hbbr', 'Relais TCP', hbbr, relayPort],
  ].map(async ([name, label, host, number]) => ({ name, label, port: number, up: await portOpen(host, number), checkedAt: now() })));
  for (const item of services) {
    const before = old.services?.find(other => other.name === item.name && other.label === item.label);
    if (before && before.up !== item.up)
      events.push(event(item.name, 'port', item.label + (item.up ? ' accessible' : ' inaccessible')));
  }
  const logSources = {};
  for (const source of ['hbbs', 'hbbr']) {
    try {
      const path = join(logFolder, source + '.log');
      const captured = jsonFile(path + '.json', 2048);
      if (!Number.isFinite(Date.parse(captured.at)) || Date.parse(captured.at) > Date.now() + 5000)
        throw Error('Invalid capture timestamp');
      events.push(...observations(path, source));
      logSources[source] = { observedAt: captured.at, available: true };
    } catch {
      logSources[source] = { observedAt: old.logSources?.[source]?.observedAt ?? null, available: false };
    }
  }
  const combined = [...new Map([...(old.events ?? []), ...events].map(e => [e.id, e])).values()]
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 750);
  atomicJson(destination, {
    version: 1, generatedAt: now(), registry: {
      available: Boolean(projection), sampledAt: projection?.sampledAt ?? old.registry?.sampledAt ?? null,
      total: projection?.total ?? old.registry?.total ?? null, excluded: projection?.excluded ?? old.registry?.excluded ?? 0,
    }, peers, services, logSources, events: combined, cursor: (start + cap) % (peers.length || 1),
  });
}

process.umask(0o027);
do {
  try { await collect(); }
  catch (error) {
    console.error('Échec collecte OSS (' + (error.code ?? 'données invalides') + ').');
    if (process.argv.includes('--once')) process.exitCode = 1;
  }
  if (process.argv.includes('--once')) break;
  await pause(interval);
} while (true);
