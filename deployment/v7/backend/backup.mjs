import { DatabaseSync, backup } from 'node:sqlite';
import { chmodSync, copyFileSync, linkSync, mkdtempSync, lstatSync, rmSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

process.umask(0o077);
const [mode,sourceArgument,destinationArgument] = process.argv.slice(2);
if (!['save','restore'].includes(mode) || !sourceArgument || !destinationArgument)
  throw Error('Usage: backup.mjs save|restore SOURCE DESTINATION');
const source = resolve(sourceArgument), destination = resolve(destinationArgument);
if (source===destination || !lstatSync(source).isFile() || existsSync(destination))
  throw Error('Source must be a regular file and destination must be new');
const sidecars = path => ['-wal','-shm','-journal'].some(suffix=>existsSync(path+suffix));
if (mode==='restore' && (sidecars(source) || sidecars(destination))) throw Error('Standalone SQLite snapshot required');
const directory = mkdtempSync(join(dirname(destination),'.v7-backup-'));
const temporary = join(directory,'snapshot.sqlite');

function check(db) {
  db.exec('PRAGMA trusted_schema=OFF');
  if (db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok') throw Error('Invalid SQLite integrity');
  const present = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name=?");
  for (const name of ['users','peers','migrations']) if (!present.get(name)) throw Error('Databk schema expected');
}

try {
  if (mode==='save') {
    const input = new DatabaseSync(source,{ readOnly:true, timeout:5000 });
    try { await backup(input,temporary); }
    finally { input.close(); }
  } else copyFileSync(source,temporary);
  const checkDb = new DatabaseSync(temporary);
  try {
    check(checkDb);
    if (checkDb.prepare('PRAGMA journal_mode=DELETE').get().journal_mode!=='delete')
      throw Error('Could not create standalone SQLite file');
  } finally { checkDb.close(); }
  chmodSync(temporary,0o600);
  linkSync(temporary,destination);
  console.log('PASS | SQLite Databk autonome, intégrité et schéma vérifiés');
} finally { rmSync(directory,{ recursive:true, force:true }); }
