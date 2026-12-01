import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import net from 'node:net';
import { setTimeout as pause } from 'node:timers/promises';

const utf8Field = (tag, text) => {
  const bytes = Buffer.from(text, 'utf8');
  assert.ok(bytes.length < 128);
  return Buffer.concat([Buffer.from([tag, bytes.length]), bytes]);
};

// RequestRelay, field 18 of RendezvousMessage. Fixtures only use short frames.
function frame(uuid, id, key) {
  const request = Buffer.concat([utf8Field(10, id), utf8Field(18, uuid), utf8Field(50, key)]);
  assert.ok(request.length < 125);
  const message = Buffer.concat([Buffer.from([0x92, 1, request.length]), request]);
  const header = Buffer.alloc(2);
  header.writeUInt16LE((message.length << 2) | 1);
  return Buffer.concat([header, message]);
}

async function until(get, assertion) {
  for (let attempt = 0; attempt < 24; attempt++) {
    const result = await get();
    if (assertion(result)) return;
    await pause(250);
  }
  throw new Error('Relay session list did not reach the expected state');
}

export async function proveRelayClose({ api, token, key, port, host = '127.0.0.1' }) {
  assert.match(key, /^[A-Za-z0-9+/]{43}=$/);
  const uuid = randomUUID();
  const sockets = [net.connect(port, host), net.connect(port, host)];
  for (const socket of sockets) {
    socket.setTimeout(23000, () => socket.destroy(new Error('Relay fixture socket timed out')));
    // Prevent an unhandled EventEmitter error before the associated wait begins.
    socket.on('error', () => {});
  }
  const path = '/api/servers/relay-v5/sessions';
  const list = () => api(path, 200, { token });
  const hasSession = ({ data }) => data.some((entry) => entry.uuid === uuid);
  try {
    await Promise.all(sockets.map((socket) => once(socket, 'connect')));
    sockets[0].write(frame(uuid, '700000001', key));
    sockets[1].write(frame(uuid, '700000002', key));
    await until(list, hasSession).catch(async (error) => {
      if (process.env.LAB_BACKEND_URL) {
        const response = await fetch(process.env.SINDORA_MANAGEMENT_ORIGIN + '/v1/relays/relay-v5/sessions', {
          headers: { authorization: 'Bearer ' + process.env.RD_MANAGEMENT_TOKEN },
        });
        const current = await response.json();
        console.error('Native relay fixture rows:', current.data?.length ?? 'unavailable');
      }
      throw error;
    });

    const payload = Buffer.from('sindora-relay-fixture');
    const received = once(sockets[1], 'data');
    sockets[0].write(payload);
    const [data] = await received;
    assert.deepEqual(data, payload);

    const ends = sockets.map((socket) => once(socket, 'end'));
    const closing = await api(path + '/' + uuid, [200, 202], { token, method: 'DELETE' });
    assert.equal(closing.state, 'closing');
    await Promise.all(ends);
    await until(list, (result) => !hasSession(result));
    console.log('PASS: real relay TCP forwarded bytes, closed both sockets after console request, session disappeared');
  } finally {
    for (const socket of sockets) socket.destroy();
  }
}
