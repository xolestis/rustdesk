import { openSync, closeSync, readSync, fstatSync, constants, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

export function boundedText(path, limit = 2_500_000) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > limit) throw Error('Invalid source file');
    const data = Buffer.alloc(stat.size + 1);
    let length = 0;
    while (length < data.length) {
      const count = readSync(fd, data, length, data.length - length, null);
      if (!count) break;
      length += count;
    }
    if (length > stat.size) throw Error('Source changed during read');
    return data.subarray(0, length).toString('utf8');
  } finally {
    closeSync(fd);
  }
}

export function jsonFile(path, limit) {
  return JSON.parse(boundedText(path, limit));
}

export function atomicJson(path, data) {
  const temporary = `${path}.${process.pid}.${randomBytes(6).toString('hex')}`;
  try {
    writeFileSync(temporary, JSON.stringify(data) + '\n', { flag: 'wx', mode: 0o640 });
    renameSync(temporary, path);
  } finally {
    try { unlinkSync(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}

export function optionalFile(path, reader) {
  try { return reader(path); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return undefined;
  }
}
