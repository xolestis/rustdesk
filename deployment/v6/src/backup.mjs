import { DatabaseSync, backup } from 'node:sqlite';
import { mkdirSync, existsSync, copyFileSync, chmodSync, lstatSync, mkdtempSync, linkSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

process.umask(0o077);
const [, , action, sourceArg, destinationArg] = process.argv;
function validate(db) {
  db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;');
  if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
      ![1,2].includes(db.prepare('PRAGMA user_version').get().user_version) ||
      db.prepare('PRAGMA foreign_key_check').get()) throw Error('SQLite integrity or version');
  const version = db.prepare('PRAGMA user_version').get().user_version;
  const tables = ['users','sessions','collections','entries','audit',...(version===2?
    ['companies','devices','grants','settings','events','client_state','user_mfa','recovery','intervention_notes']:[])];
  for (const name of tables)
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
  const staging = mkdtempSync(join(dirname(destination), '.sindora-backup-'));
  const stage = join(staging, 'console.sqlite');
  try {
    if (action === 'save') {
      const input = new DatabaseSync(source, { readOnly: true, timeout: 5000 });
      try {
        validate(input);
        await backup(input, stage);
        const exported = new DatabaseSync(stage);
        try {
          if (exported.prepare('PRAGMA journal_mode=DELETE').get().journal_mode !== 'delete')
            throw Error('Could not make a standalone backup');
          validate(exported);
        } finally { exported.close(); }
      } finally { input.close(); }
    } else {
      copyFileSync(source, stage);
      const restored = new DatabaseSync(stage);
      try {
        validate(restored);
        restored.exec('PRAGMA query_only=OFF; DELETE FROM sessions');
      }
      finally { restored.close(); }
    }
    chmodSync(stage, 0o600);
    linkSync(stage, destination);
    console.log(action === 'save' ? 'Sauvegarde créée.' : 'Restauration créée, sessions invalidées.');
  } finally { rmSync(staging, { recursive: true, force: true }); }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
