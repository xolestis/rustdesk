import { DatabaseSync, backup } from 'node:sqlite';
import { mkdirSync, existsSync, copyFileSync, chmodSync, constants, lstatSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

process.umask(0o077);
const [, , action, sourceArg, destinationArg] = process.argv;
function validate(db) {
  db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;');
  if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
      db.prepare('PRAGMA user_version').get().user_version !== 1 ||
      db.prepare('PRAGMA foreign_key_check').get()) throw Error('SQLite integrity or version');
  for (const name of ['users','sessions','collections','entries','audit'])
    if (!db.prepare("SELECT name FROM sqlite_schema WHERE name=? AND type='table'").get(name))
      throw Error('Unexpected console schema');
}
try {
  if (!['save','restore'].includes(action) || !sourceArg || !destinationArg)
    throw Error('Use backup.mjs save|restore SOURCE DESTINATION');
  const source = resolve(sourceArg);
  const destination = resolve(destinationArg);
  if (!lstatSync(source).isFile() || source === destination || existsSync(destination))
    throw Error('Source must be a regular file and destination must be new');
  if (action === 'restore' && ['-wal','-shm','-journal'].some(suffix => existsSync(source + suffix) || existsSync(destination + suffix)))
    throw Error('Restore requires an offline standalone backup and new destination');
  mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
  const input = new DatabaseSync(source, { readOnly: true, timeout: 5000 });
  try {
    validate(input);
    if (action === 'save') {
      // Use a private, exclusive staging file and publish only a complete backup.
      const stage = destination + '.' + process.pid + '.tmp';
      try {
        await backup(input, stage);
        const exported = new DatabaseSync(stage);
        try {
          if (exported.prepare('PRAGMA journal_mode=DELETE').get().journal_mode !== 'delete')
            throw Error('Could not make a standalone backup');
          validate(exported);
        } finally { exported.close(); }
        copyFileSync(stage, destination, constants.COPYFILE_EXCL);
      } finally {
        const { rmSync } = await import('node:fs');
        rmSync(stage, { force: true });
      }
    } else {
      copyFileSync(source, destination, constants.COPYFILE_EXCL);
      const restored = new DatabaseSync(destination);
      try { restored.exec('PRAGMA trusted_schema=OFF; DELETE FROM sessions'); }
      finally { restored.close(); }
    }
    chmodSync(destination, 0o600);
    console.log(action === 'save' ? 'Sauvegarde créée.' : 'Restauration créée, sessions invalidées.');
  } finally { input.close(); }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
