import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, symlinkSync, readFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { exportRegistry } from '../src/export-registry.mjs';
import { observations } from '../src/logs.mjs';
import { boundedText } from '../src/io.mjs';
import { checkPassword, makePassword, sessionHash, openStore, legacySchema } from '../src/store.mjs';
import { append, query, prune, csv } from "../src/history.mjs";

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

test('migrates a V6 database once while leaving a V6 rollback copy intact', t => {
  const dir = temporary(t);
  const old = join(dir,'v6.sqlite');
  const current = join(dir,'v61.sqlite');
  const db = new DatabaseSync(old);
  db.exec(legacySchema);
  db.exec("INSERT INTO users(login,password,role) VALUES ('admin','test-fixture','admin');");
  db.exec("INSERT INTO audit VALUES (1,'2026-07-14T12:15:00Z','admin','collection_created','LAB');");
  db.close();
  copyFileSync(old,current);
  const upgraded = openStore(current);
  assert.equal(upgraded.prepare('PRAGMA user_version').get().user_version,2);
  assert.equal(upgraded.prepare('SELECT login FROM users').get().login,'admin');
  assert.equal(upgraded.prepare('SELECT kind FROM events').get().kind,'collection_created');
  upgraded.close();
  const again = openStore(current);
  assert.equal(again.prepare('SELECT count(*) AS total FROM events').get().total,1);
  again.close();
  const original = new DatabaseSync(old,{ readOnly:true });
  assert.equal(original.prepare('PRAGMA user_version').get().user_version,1);
  assert.equal(original.prepare('SELECT count(*) AS total FROM audit').get().total,1);
  original.close();
});

test('does not expose pre-assignment or former-company history to different companies', t => {
  const db = openStore(join(temporary(t),'data.sqlite'));
  const admin={ id:1,role:'admin' };
  const technician={ id:2,role:'technician' };
  db.exec("INSERT INTO users(login,password,role) VALUES ('admin','x','admin'),('technician','x','technician');");
  db.exec("INSERT INTO companies(name) VALUES ('Alpha'),('Beta'); INSERT INTO grants VALUES (2,1);");
  append(db,{ category:'session',source:'console',kind:'launch',device:'111111111',company:null });
  append(db,{ category:'session',source:'console',kind:'launch',device:'111111111',company:1 });
  append(db,{ category:'session',source:'console',kind:'launch',device:'111111111',company:2 });
  append(db,{ category:'security',source:'rustdesk-client',kind:'reporter_conflict',company:1 });
  const all = new URLSearchParams();
  assert.equal(query(db,admin,all,{}).items.length,4);
  assert.deepEqual(query(db,technician,all,{}).items.map(x=>x.company),['Alpha']);
  db.close();
});

test('cleans expired journal and client rows and escapes spreadsheet formulas', t => {
  const db = openStore(join(temporary(t),'data.sqlite'));
  db.exec('UPDATE settings SET retention=1; INSERT INTO client_state(device,reporter,sys_at) VALUES (\'123456789\',\'fixture\',1);');
  append(db,{ category:'session',source:'console',kind:'launch',at:10 });
  append(db,{ category:'session',source:'console',kind:'launch' });
  prune(db);
  assert.equal(db.prepare('SELECT count(*) count FROM events').get().count,1);
  assert.equal(db.prepare('SELECT count(*) count FROM client_state').get().count,0);
  assert.match(csv([{ at:0,kind:' =FORMULA()',payload:{} }]),/"' =FORMULA\(\)"/);
  db.close();
});
