import { createConnection } from 'node:net';

export const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id);
function varint(n) {
  const result = [];
  while (n >= 128) {
    result.push((n % 128) | 128);
    n = Math.floor(n / 128);
  }
  return Buffer.from([...result, n]);
}

function field(number, data) {
  const value = Buffer.from(data);
  return Buffer.concat([varint(number * 8 + 2), varint(value.length), value]);
}

function framed(data) {
  const width = data.length <= 63 ? 1 : data.length <= 16383 ? 2 : 3;
  const header = Buffer.alloc(width);
  header.writeUIntLE(data.length * 4 + width - 1, 0, width);
  return Buffer.concat([header, data]);
}

function readVarint(data, start) {
  let n = 0;
  let factor = 1;
  for (let i = start; i < data.length && i < start + 5; i++) {
    n += (data[i] & 127) * factor;
    if (data[i] < 128) return [n, i + 1];
    factor *= 128;
  }
  throw Error('Invalid protobuf varint');
}

function onlyField(data, tag) {
  const [actual, position] = readVarint(data, 0);
  const [size, start] = readVarint(data, position);
  if (actual !== tag * 8 + 2 || start + size !== data.length) throw Error('Invalid protobuf field');
  return data.subarray(start);
}

// OSS 1.1.16 uses the NAT TCP listener for presence from a non-loopback peer.
export function onlineRequest(host, port, ids) {
  if (!ids.length || ids.length > 32 || !ids.every(validId)) throw Error('Invalid presence batch');
  const message = framed(field(23, Buffer.concat(ids.map(id => field(2, id)))));
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port });
    let packet = Buffer.alloc(0);
    let received = false;
    socket.setTimeout(1800);
    socket.once('connect', () => socket.write(message));
    socket.on('timeout', () => socket.destroy(Error('Presence timeout')));
    socket.once('error', reject);
    socket.once('close', () => {
      if (!received) reject(Error('Presence response missing'));
    });
    socket.on('data', chunk => {
      try {
        packet = Buffer.concat([packet, chunk]);
        if (packet.length > 128) throw Error('Presence frame too long');
        const width = (packet[0] & 3) + 1;
        if (packet.length < width) return;
        const size = packet.readUIntLE(0, width) >>> 2;
        if (size > 124 || size === 0) throw Error('Invalid presence frame size');
        if (packet.length < width + size) return;
        if (packet.length !== width + size) throw Error('Unexpected presence frame data');
        const bits = onlyField(onlyField(packet.subarray(width), 24), 1);
        if (bits.length !== Math.ceil(ids.length / 8)) throw Error('Invalid presence bitmap length');
        received = true;
        socket.destroy();
        resolve(ids.map((_, i) => Boolean(bits[i >> 3] & (128 >> (i % 8)))));
      } catch (error) {
        socket.destroy(error);
      }
    });
  });
}

export function portOpen(host, port) {
  return new Promise(resolve => {
    const socket = createConnection({ host, port });
    socket.setTimeout(1500);
    socket.once('error', () => resolve(false));
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
  });
}
