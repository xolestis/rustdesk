import { DatabaseSync } from 'node:sqlite';
import { validId } from './native.mjs';
import { atomicJson } from './io.mjs';

export const inventoryLimit = 20000;

// Read through SQLite's locking and snapshot logic. Copying a live database file
// would miss uncheckpointed WAL transactions. Keep the read transaction short.
export function exportRegistry(source, output) {
  const db = new DatabaseSync(source, { readOnly: true, timeout: 1000 });
  try {
    db.exec('PRAGMA query_only=ON; BEGIN');
    let excluded = 0;
    let total = 0;
    const ids = [];
    for (const { id } of db.prepare('SELECT id FROM peer ORDER BY id').iterate()) {
      total++;
      if (!validId(id)) excluded++;
      else if (ids.length < inventoryLimit) ids.push(id);
    }
    db.exec('COMMIT');
    const snapshot = { version: 1, sampledAt: new Date().toISOString(), total, excluded, ids };
    atomicJson(output, snapshot);
  } finally {
    db.close();
  }
}

if (process.argv.length === 4) {
  try { exportRegistry(process.argv[2], process.argv[3]); }
  catch (error) {
    console.error('Échec export registre OSS (' + (error.code ?? 'source invalide') + ').');
    process.exitCode = 1;
  }
}
