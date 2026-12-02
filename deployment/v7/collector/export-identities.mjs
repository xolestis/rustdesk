import { DatabaseSync } from 'node:sqlite';
import { atomicJson } from './io.mjs';
import { validId } from './native.mjs';

const [source, identityFile, registryFile] = process.argv.slice(2);
process.umask(0o027);
if (!source || !identityFile || !registryFile) throw Error('OSS exporter paths required');
const db = new DatabaseSync(source, { readOnly:true, timeout:1000 });
try {
  db.exec('PRAGMA query_only=ON; BEGIN');
  const ids = [], identities = [];
  let total=0, excluded=0;
  for (const { id,uuid } of db.prepare('SELECT id,uuid FROM peer ORDER BY id').iterate()) {
    total++;
    if (!validId(id)) { excluded++; continue; }
    if (ids.length >= 20000) continue;
    ids.push(id);
    if (uuid instanceof Uint8Array && [16,32,36].includes(uuid.length))
      identities.push({ id, uuid:Buffer.from(uuid).toString('base64') });
  }
  db.exec('COMMIT');
  const sampledAt = new Date().toISOString();
  atomicJson(identityFile,{ sampledAt,identities });
  atomicJson(registryFile,{ version:1,sampledAt,total,excluded,ids });
} finally { db.close(); }
