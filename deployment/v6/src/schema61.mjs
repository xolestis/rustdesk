export const migration61 = `
BEGIN IMMEDIATE;
ALTER TABLE users ADD COLUMN given_name TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN family_name TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT '';
CREATE TABLE companies (
 id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE NOT NULL,
 notes TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1))
) STRICT;
CREATE TABLE grants (
 user_id INTEGER REFERENCES users(id) ON DELETE CASCADE NOT NULL,
 company_id INTEGER REFERENCES companies(id) NOT NULL, PRIMARY KEY(user_id,company_id)
) STRICT;
CREATE TABLE devices (
 id TEXT PRIMARY KEY, company_id INTEGER REFERENCES companies(id),
 alias TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
 archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1))
) STRICT;
CREATE INDEX devices_scope ON devices(company_id);
CREATE TABLE settings (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 retention INTEGER NOT NULL DEFAULT 90 CHECK(retention BETWEEN 1 AND 365),
 require_mfa INTEGER NOT NULL DEFAULT 0 CHECK(require_mfa IN (0,1))
) STRICT;
INSERT INTO settings (singleton) VALUES (1);
CREATE TABLE user_mfa (
 user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 seed TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0 CHECK(active IN (0,1)),
 last_slot INTEGER NOT NULL DEFAULT -1, created INTEGER NOT NULL
) STRICT;
CREATE TABLE recovery (
 user_id INTEGER REFERENCES users(id) ON DELETE CASCADE NOT NULL,
 code_hash TEXT NOT NULL, PRIMARY KEY(user_id,code_hash)
) STRICT;
CREATE TABLE client_state (
 device TEXT PRIMARY KEY, reporter TEXT NOT NULL, hostname TEXT, os TEXT, version TEXT,
 sys_at INTEGER, heartbeat INTEGER
) STRICT;
CREATE TABLE events (
 id INTEGER PRIMARY KEY, event_key TEXT UNIQUE,
 at INTEGER NOT NULL, category TEXT NOT NULL, kind TEXT NOT NULL, source TEXT NOT NULL,
 device TEXT, company_id INTEGER REFERENCES companies(id), actor TEXT,
 related TEXT, payload TEXT NOT NULL
) STRICT;
CREATE INDEX events_scope ON events(company_id,at);
CREATE INDEX events_session ON events(device,related,kind,at);
CREATE INDEX events_filter ON events(category,at);
CREATE TABLE intervention_notes (
 event_id INTEGER REFERENCES events(id) ON DELETE CASCADE NOT NULL,
 id INTEGER PRIMARY KEY, at INTEGER NOT NULL, actor TEXT NOT NULL, note TEXT NOT NULL
) STRICT;
INSERT INTO events(at,category,kind,source,actor,payload)
 SELECT unixepoch(at)*1000,'administration',action,'console',actor,json_object('target',target)
 FROM audit WHERE unixepoch(at) IS NOT NULL;
DELETE FROM audit;
PRAGMA user_version=2;
COMMIT;
`;
