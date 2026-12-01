import { migration61 } from './schema61.mjs';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
export const loginName = name => typeof name === 'string' && /^[a-z0-9._-]{3,48}$/.test(name);
export const acceptablePassword = password => typeof password === 'string' && password.length >= 14 && password.length <= 128;
export const sessionHash = token => createHash('sha256').update(token).digest('hex');
export const cookieToken = () => randomBytes(32).toString('hex');

export async function makePassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${(await derive(password, salt, 64)).toString('hex')}`;
}

export async function checkPassword(password, hash) {
  const [salt, reference] = hash.split(':');
  const actual = await derive(password, salt, 64);
  return timingSafeEqual(actual, Buffer.from(reference, 'hex'));
}

export const legacySchema = `
BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, login TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','technician')), enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1))
) STRICT;
CREATE TABLE IF NOT EXISTS sessions (
  hash TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE NOT NULL, expires INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS collections (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('group','book')),
  UNIQUE(kind, name)
) STRICT;
CREATE TABLE IF NOT EXISTS entries (
  collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  device TEXT NOT NULL, label TEXT NOT NULL, PRIMARY KEY(collection_id, device)
) STRICT;
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY, at TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL
) STRICT;
PRAGMA user_version=1;
COMMIT;
`;

export function openStore(path) {
  const store = new DatabaseSync(path, { timeout: 5000 });
  const { user_version } = store.prepare('PRAGMA user_version').get();
  if (user_version > 2) { store.close(); throw Error('Unsupported database schema'); }
  store.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF;');
  if (user_version === 0) store.exec(legacySchema);
  if (user_version < 2) store.exec(migration61);
  return store;
}

export function record(store, actor, action, target = '') {
  const category = action.startsWith('mfa_') || action.startsWith('login') ? 'auth' : 'administration';
  store.prepare("INSERT INTO events(at,category,kind,source,actor,payload) VALUES (?,?,?,'console',?,?)")
    .run(Date.now(),category,action,actor,JSON.stringify({target}));
}

export function transaction(store, run) {
  store.exec('BEGIN IMMEDIATE');
  try {
    const result = run();
    store.exec('COMMIT');
    return result;
  } catch (error) {
    store.exec('ROLLBACK');
    throw error;
  }
}
