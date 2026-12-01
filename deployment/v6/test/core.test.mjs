import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, symlinkSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { exportRegistry } from '../src/export-registry.mjs';
import { observations } from '../src/logs.mjs';
import { boundedText } from '../src/io.mjs';
import { checkPassword, makePassword, sessionHash } from '../src/store.mjs';

function temporary(t) {
  const directory = mkdtempSync(join(tmpdir(), 'sindora-v6-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test('reads committed WAL records only, emitting IDs and excluding native secrets', t => {
  const dir = temporary(t);
  const source = join(dir,'native.sqlite');
  const output = join(dir,'registry.json');
  const writer = new DatabaseSync(source);
  t.after(() => writer.close());
  writer.exec("PRAGMA journal_mode=WAL; CREATE TABLE peer(id TEXT, pk TEXT); INSERT INTO peer VALUES ('701116001','private-marker');");
  writer.exec("BEGIN; INSERT INTO peer VALUES ('701116002','private-marker'); INSERT INTO peer VALUES ('invalid id','private-marker');");
  exportRegistry(source,output);
  assert.deepEqual(JSON.parse(readFileSync(output)).ids,['701116001']);
  writer.exec('COMMIT');
  exportRegistry(source,output);
  const data = readFileSync(output,'utf8');
  assert.deepEqual(JSON.parse(data).ids,['701116001','701116002']);
  assert.equal(JSON.parse(data).excluded,1);
  assert.ok(!data.includes('private-marker'));
});

test('rejects symlinks and oversized input files', t => {
  const dir = temporary(t);
  const source = join(dir,'source');
  writeFileSync(source,'abcdefgh');
  symlinkSync(source,join(dir,'alias'));
  assert.throws(() => boundedText(join(dir,'alias')), { code:'ELOOP' });
  assert.throws(() => boundedText(source,4), /Invalid source file/);
});

test('publishes known observations and drops raw sensitive fields and unknown lines', t => {
  const dir = temporary(t);
  const file = join(dir,'hbbs.log');
  const prefix = '2026-07-14T12:15:00Z [2026-07-14 12:15:00] INFO [src/peer.rs] ';
  writeFileSync(file, prefix + 'update_pk 701116001 192.0.2.15:1234 abc private-marker\n' + prefix + 'Key: private-marker\n');
  const rows = observations(file,'hbbs');
  assert.equal(rows.length,1);
  assert.equal(rows[0].device,'701116001');
  assert.ok(!JSON.stringify(rows).includes('private-marker'));
  assert.ok(!JSON.stringify(rows).includes('192.0.2.15'));
});

test('stores a distinct salted password hash and hashes session tokens', async () => {
  const secret = 'fixture-password-only';
  const first = await makePassword(secret);
  assert.ok(await checkPassword(secret,first));
  assert.ok(!await checkPassword('wrong-passphrase',first));
  assert.notEqual(first,await makePassword(secret));
  assert.notEqual(sessionHash(secret),secret);
});
