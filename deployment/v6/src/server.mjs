import { createServer } from 'node:http';
import { createServer as createTLS } from 'node:https';
import { mkdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore, transaction, makePassword, checkPassword, loginName, acceptablePassword, cookieToken, sessionHash, record } from './store.mjs';
import { jsonFile, boundedText } from './io.mjs';
import { validId } from './native.mjs';
import { route61, visibility } from './routes61.mjs';
import { changeGrants } from './organization.mjs';
import { absorbNative, prune, query, settings } from './history.mjs';
import { clientPaths, ingest } from './telemetry.mjs';
import { mfaActive, mfaStatus, verifyFactor } from './mfa.mjs';

process.umask(0o077);
const origin = new URL(process.env.V6_ORIGIN ?? 'http://localhost:21226');
const lab = process.env.V6_INSECURE_LAB === '1';
const lan = process.env.V61_LAB_LAN === '1';
const tlsCert = process.env.V61_TLS_CERT;
const tlsKey = process.env.V61_TLS_KEY;
if (Boolean(tlsCert) !== Boolean(tlsKey)) throw Error('TLS files must be configured together');
const tls = tlsCert ? { cert:readFileSync(tlsCert),key:readFileSync(tlsKey),minVersion:'TLSv1.2' } : null;
const httpServer = (options,handler) => tls ? createTLS({ ...options,...tls },handler) : createServer(options,handler);
const validLabHost = name => ['localhost','127.0.0.1'].includes(name) ||
  (lan && /^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)\d{1,3}\.\d{1,3}$/.test(name));
const port = Number(process.env.V6_PORT ?? 8080);
if (!['https:', 'http:'].includes(origin.protocol) || origin.href !== origin.origin + '/' ||
    origin.username || origin.password || (origin.protocol !== 'https:' &&
      (!lab || !validLabHost(origin.hostname)))) throw Error('Invalid public origin');
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid HTTP port');
const directory = process.env.V6_DATA_DIR ?? '/data';
const snapshotPath = process.env.V6_SNAPSHOT ?? '/state/snapshot.json';
mkdirSync(directory, { recursive: true, mode: 0o700 });
const db = openStore(join(directory, 'console.sqlite'));
const owner = process.env.V6_ADMIN_USER ?? 'admin';
if (!db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
  const password = boundedText(process.env.V6_ADMIN_PASSWORD_FILE ?? '/run/secrets/admin_password', 256).trim();
  if (!loginName(owner) || !acceptablePassword(password)) throw Error('Invalid initial administrator');
  db.prepare('INSERT INTO users (login,password,role) VALUES (?,?,?)')
    .run(owner, await makePassword(password), 'admin');
}
db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now());
const dummyHash = await makePassword(cookieToken());
const cookieName = origin.protocol === 'https:' ? '__Host-sindora' : 'sindora-lab';
const cookieAttrs = 'Path=/; HttpOnly; SameSite=Strict' + (origin.protocol === 'https:' ? '; Secure' : '');
const sessionDuration = 8 * 60 * 60 * 1000;
const webRoot = join(dirname(fileURLToPath(import.meta.url)), 'web');
const staticFiles = new Map([
  ['/', ['index.html','text/html']], ['/app.js',['app.js','text/javascript']],
  ['/style.css',['style.css','text/css']], ['/logo.svg',['logo.svg','image/svg+xml']],
  ['/icon.svg',['icon.svg','image/svg+xml']],
].map(([key,[file,type]]) => [key, { content: readFileSync(join(webRoot, file)), type }]));

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = message => { throw new HttpError(400, message); };
const forbidden = () => { throw new HttpError(403, 'Accès refusé'); };
const missing = () => { throw new HttpError(404, 'Ressource introuvable'); };
const requireAdmin = user => { if (user.role !== 'admin') forbidden(); };
const fields = (data, ...names) => {
  if (!data || Array.isArray(data) || typeof data !== 'object' ||
      Object.keys(data).some(key => !names.includes(key))) bad('Champs invalides');
};
const cleanText = (value, limit, required = false, multiline = false) => {
  if (typeof value !== 'string' || value.length > limit || (multiline ? /[\x00-\x09\x0b\x0c\x0e-\x1f\x7f]/ : /[\x00-\x1f\x7f]/).test(value) ||
      (required && !value.trim())) bad('Texte invalide');
  return value.trim();
};

async function body(req, limit = 8192, acceptText = false) {
  if (!acceptText && !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) bad('JSON requis');
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'Corps trop volumineux');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { bad('JSON invalide'); }
}

function session(req) {
  const cookie = (req.headers.cookie ?? '').split(';')
    .map(item => item.trim()).find(item => item.startsWith(cookieName + '='));
  const token = cookie?.slice(cookieName.length + 1);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const hash = sessionHash(token);
  const user = db.prepare(`
    SELECT u.id,u.login,u.role FROM sessions AS s JOIN users AS u ON u.id=s.user_id
    WHERE s.hash=? AND s.expires>? AND u.enabled=1
  `).get(hash, Date.now());
  return user ? { ...user, hash } : null;
}

const maxAuthentications = 4;
const attempts = new Map();
const factorAttempts = new Map();
let verifying = 0;
async function authenticate(req, res) {
  let data = await body(req);
  fields(data, 'login', 'password','code');
  if (!loginName(data.login) || !acceptablePassword(data.password))
    throw new HttpError(401, 'Identifiants invalides');
  const now = Date.now();
  const address = req.socket.remoteAddress;
  for (const [key, value] of attempts) if (value.reset < now) attempts.delete(key);
  if (attempts.size >= 300 && !attempts.has(address)) throw new HttpError(429, 'Réessaie plus tard');
  const window = attempts.get(address) ?? { count: 0, reset: now + 60000 };
  attempts.set(address, window);
  if (++window.count > 16 || verifying >= maxAuthentications) throw new HttpError(429, 'Réessaie plus tard');
  const user = db.prepare('SELECT * FROM users WHERE login=? AND enabled=1').get(data.login);
  verifying++;
  let ok;
  try {
    ok = await checkPassword(data.password, user?.password ?? dummyHash);
    if (ok && user && mfaActive(db,user.id)) {
      if (data.code === undefined || data.code === '') throw new HttpError(428,'Code MFA requis');
      for (const [id,state] of factorAttempts) if (state.reset<now) factorAttempts.delete(id);
      const factor = factorAttempts.get(user.id) ?? { count:0,reset:now+60000 };
      factorAttempts.set(user.id,factor);
      if (++factor.count>8) {
        if (factor.count===9) record(db,user.login,'mfa_login_limited');
        throw new HttpError(429,'Réessaie plus tard');
      }
      ok = await verifyFactor(db,user.id,data.code);
    }
  }
  finally { verifying--; }
  // Re-read after the asynchronous derivation to respect concurrent revocation.
  if (!ok || !user || !db.prepare('SELECT 1 FROM users WHERE id=? AND password=? AND enabled=1').get(user.id, user.password)) {
    record(db, data.login, 'login_rejected');
    throw new HttpError(401, 'Identifiants invalides');
  }
  const token = cookieToken();
  transaction(db, () => {
    db.prepare('DELETE FROM sessions WHERE expires <= ?').run(now);
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(sessionHash(token), user.id, now + sessionDuration);
    record(db, user.login, 'login');
  });
  res.setHeader('Set-Cookie', `${cookieName}=${token}; ${cookieAttrs}; Max-Age=${sessionDuration / 1000}`);
  return { login:user.login, role:user.role, mfa:mfaStatus(db,user.id) };
}

const fresh = (at, max) => Number.isFinite(Date.parse(at)) && Date.now() - Date.parse(at) <= max &&
  Date.parse(at) <= Date.now() + 5000;
function dataSnapshot() {
  let current;
  try { current = jsonFile(snapshotPath, 8_000_000); } catch { current = null; }
  if (current?.version !== 1 || !Array.isArray(current.peers) || !Array.isArray(current.services) ||
      !Array.isArray(current.events)) return {
    registry: { available: false, total: null }, services: [], peers: [], logSources: {}, events: [],
  };
  return {
    generatedAt: current.generatedAt,
    registry: { ...current.registry, fresh: Boolean(current.registry?.available) && fresh(current.registry?.sampledAt, 150000) },
    services: current.services.map(item => ({ ...item, up: fresh(item.checkedAt, 90000) ? item.up : null })),
    peers: current.peers.map(item => ({ id: item.id, checkedAt: item.checkedAt,
      online: fresh(item.checkedAt, 90000) ? item.online ?? null : null })),
    logSources: Object.fromEntries(Object.entries(current.logSources ?? {}).map(([name,value]) =>
      [name,{ ...value, fresh: Boolean(value.available) && fresh(value.observedAt, 150000) }])),
    events: current.events,
  };
}

function requireCurrentAdmin(req, user) {
  const current = session(req);
  if (!current || current.id !== user.id) forbidden();
  requireAdmin(current);
}

function listCollections(user) {
  const collections = db.prepare('SELECT * FROM collections ORDER BY kind,name').all();
  const entries = db.prepare('SELECT collection_id,device,label FROM entries ORDER BY device').all();
  const indexed = new Map(collections.map(collection => [collection.id, { ...collection, entries: [] }]));
  for (const { collection_id, ...entry } of entries)
    if (visibility(db,user,entry.device)) indexed.get(collection_id)?.entries.push(entry);
  return [...indexed.values()].filter(item=>user.role==='admin' || item.entries.length);
}

function profile(data,current = {}) {
  const value = ['given_name','family_name','email'].map(name=>cleanText(data[name] ?? current[name] ?? '',120));
  if (value[2] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value[2])) bad('Adresse mail invalide');
  return value;
}

async function changeUser(req, user, id) {
  requireAdmin(user);
  const data = await body(req);
  if (id === undefined) {
    fields(data, 'login','password','role','given_name','family_name','email');
    if (!loginName(data.login) || !acceptablePassword(data.password) ||
        !['admin','technician'].includes(data.role)) bad('Compte invalide');
    const password = await makePassword(data.password);
    requireCurrentAdmin(req, user);
    transaction(db, () => {
      db.prepare('INSERT INTO users (login,password,role,given_name,family_name,email) VALUES (?,?,?,?,?,?)').run(data.login,password,data.role,...profile(data));
      record(db, user.login, 'user_created', data.login);
    });
  } else {
    fields(data, 'role','enabled','password','given_name','family_name','email');
    if (data.role !== undefined && !['admin','technician'].includes(data.role)) bad('Rôle invalide');
    if (data.enabled !== undefined && typeof data.enabled !== 'boolean') bad('État invalide');
    if (data.password !== undefined && !acceptablePassword(data.password)) bad('Mot de passe invalide');
    const password = data.password === undefined ? undefined : await makePassword(data.password);
    requireCurrentAdmin(req, user);
    transaction(db, () => {
      const current = db.prepare('SELECT * FROM users WHERE id=?').get(id);
      if (!current) missing();
      const role = data.role ?? current.role;
      const enabled = Number(data.enabled ?? current.enabled);
      if (current.id === user.id && (role !== 'admin' || !enabled))
        bad('Ton compte administrateur doit rester actif');
      db.prepare('UPDATE users SET role=?, enabled=?, password=?, given_name=?,family_name=?,email=? WHERE id=?')
        .run(role, enabled, password ?? current.password,...profile(data,current), id);
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
      record(db, user.login, 'user_modified', current.login);
    });
  }
  return { ok: true };
}

async function changeCollection(req, user, id, member) {
  requireAdmin(user);
  if (id === undefined) {
    const data = await body(req);
    requireCurrentAdmin(req, user);
    fields(data, 'name','kind');
    const name = cleanText(data.name, 80, true);
    if (!['book','group'].includes(data.kind)) bad('Type invalide');
    transaction(db, () => {
      db.prepare('INSERT INTO collections (name,kind) VALUES (?,?)').run(name,data.kind);
      record(db,user.login,'collection_created',name);
    });
  } else {
    const current = db.prepare('SELECT * FROM collections WHERE id=?').get(id);
    if (!current) missing();
    if (member === 'entries' && req.method === 'POST') {
      const data = await body(req);
      requireCurrentAdmin(req, user);
      fields(data,'device','label');
      if (!validId(data.device)) bad('Identifiant RustDesk invalide');
      const label = cleanText(data.label ?? '', 100);
      transaction(db, () => {
        db.prepare('INSERT INTO entries VALUES (?,?,?) ON CONFLICT(collection_id,device) DO UPDATE SET label=excluded.label')
          .run(id,data.device,label);
        record(db,user.login,'entry_saved',data.device);
      });
    } else if (!member && req.method === 'PATCH') {
      const data = await body(req);
      requireCurrentAdmin(req, user);
      fields(data,'name');
      const name = cleanText(data.name,80,true);
      transaction(db, () => {
        if (!db.prepare('UPDATE collections SET name=? WHERE id=?').run(name,id).changes) missing();
        record(db,user.login,'collection_renamed',name);
      });
    } else if (member && req.method === 'DELETE') {
      if (!validId(member)) bad('Identifiant RustDesk invalide');
      transaction(db, () => {
        db.prepare('DELETE FROM entries WHERE collection_id=? AND device=?').run(id,member);
        record(db,user.login,'entry_removed',member);
      });
    } else if (!member && req.method === 'DELETE') {
      transaction(db, () => {
        db.prepare('DELETE FROM collections WHERE id=?').run(id);
        record(db,user.login,'collection_removed',current.name);
      });
    } else missing();
  }
  return { ok: true };
}

const check = { fields,cleanText,bad,missing,forbidden,requireAdmin,
  limited:()=>{ throw new HttpError(429,'Réessaie plus tard'); },
  unavailable:message=>{ throw new HttpError(503,message); },
  invalidPeer:()=>{ throw new HttpError(409,'Identifiant absent du registre OSS frais'); },
};

function refreshNative() {
  try {
    const snapshot = dataSnapshot();
    if (snapshot.generatedAt) transaction(db,()=>absorbNative(db,snapshot));
  } catch { console.error('Échec import des observations OSS'); }
}
const refreshTimer = setInterval(refreshNative,3000);
const pruneTimer = setInterval(()=>{ try { prune(db); } catch { console.error('Échec rétention'); } },3600000);
refreshTimer.unref();
pruneTimer.unref();
refreshNative();
prune(db);

async function route(req, res, url) {
  const path = url.pathname;
  const method = req.method;
  if (path === '/api/health' && method === 'GET') return { status: 'ok' };
  if (path === '/api/login' && method === 'POST') return authenticate(req,res);
  const user = session(req);
  if (!user) throw new HttpError(401, 'Connecte-toi');
  if (path === '/api/me' && method === 'GET') return { login:user.login, role:user.role, mfa:mfaStatus(db,user.id) };
  if (settings(db).require_mfa && !mfaActive(db,user.id) &&
      !['/api/logout','/api/mfa','/api/mfa/enroll','/api/mfa/confirm'].includes(path))
    throw new HttpError(428,'Enrôlement MFA nécessaire');
  if (/^\/api\/(companies|devices|history|journal\.csv|settings|mfa)(\/|$)/.test(path))
    return route61({ db,req,res,url,user,read:body,check,snapshot:dataSnapshot,current:()=>{
      if (!session(req)) forbidden();
    } });
  if (path === '/api/logout' && method === 'POST') {
    db.prepare('DELETE FROM sessions WHERE hash=?').run(user.hash);
    res.setHeader('Set-Cookie', `${cookieName}=; ${cookieAttrs}; Max-Age=0`);
    return { ok: true };
  }
  if (path === '/api/snapshot' && method === 'GET') {
    const { events, ...snapshot } = dataSnapshot();
    if (user.role==='admin') return snapshot;
    snapshot.peers = snapshot.peers.filter(peer=>visibility(db,user,peer.id));
    return { ...snapshot, registry:{ ...snapshot.registry,total:snapshot.peers.length,excluded:0 }, logSources:{} };
  }
  if (path === '/api/events' && method === 'GET') {
    requireAdmin(user);
    return { observed:dataSnapshot().events, administrative:query(db,user,new URLSearchParams('category=administration'),check).items
      .map(e=>({ at:new Date(e.at).toISOString(),actor:e.actor,action:e.kind,target:e.payload.target })) };
  }
  if (path === '/api/users' && method === 'GET') {
    requireAdmin(user);
    const grants = db.prepare('SELECT company_id FROM grants WHERE user_id=? ORDER BY company_id');
    return db.prepare('SELECT id,login,role,enabled,given_name,family_name,email FROM users ORDER BY login').all()
      .map(item=>({ ...item,companies:grants.all(item.id).map(row=>row.company_id), mfa:mfaActive(db,item.id) }));
  }
  if (path === '/api/users' && method === 'POST') return changeUser(req,user);
  const grant = path.match(/^\/api\/users\/(\d{1,9})\/grants$/);
  if (grant && method === 'PUT') {
    requireAdmin(user);
    const data = await body(req);
    requireCurrentAdmin(req,user);
    fields(data,'companies');
    return changeGrants(db,user,Number(grant[1]),data.companies,check);
  }
  let match = path.match(/^\/api\/users\/(\d{1,9})$/);
  if (match && method === 'PATCH') return changeUser(req,user,Number(match[1]));
  if (path === '/api/collections' && method === 'GET') return listCollections(user);
  if (path === '/api/collections' && method === 'POST') return changeCollection(req,user);
  match = path.match(/^\/api\/collections\/(\d{1,9})(?:\/([^/]+))?$/);
  if (match && ((match[2] === 'entries' && method === 'POST') || method === 'DELETE' || (!match[2] && method === 'PATCH')))
    return changeCollection(req,user,Number(match[1]),match[2]);
  missing();
}

const server = httpServer({ headersTimeout: 5000, requestTimeout: 10000, maxHeaderSize: 8192 }, async (req,res) => {
  const headers = {
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY', 'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  };
  if (origin.protocol === 'https:') headers['Strict-Transport-Security'] = 'max-age=31536000';
  for (const [key,value] of Object.entries(headers)) res.setHeader(key,value);
  try {
    if (req.headers.host !== origin.host || !/^\/(?!\/)/.test(req.url)) forbidden();
    if (!['GET','HEAD'].includes(req.method) && req.headers.origin !== origin.origin) forbidden();
    const url = new URL(req.url, origin);
    const path = url.pathname;
    const asset = staticFiles.get(path);
    if (asset && ['GET','HEAD'].includes(req.method)) {
      res.setHeader('Content-Type', asset.type + '; charset=utf-8');
      res.end(req.method === 'HEAD' ? undefined : asset.content);
      return;
    }
    const result = await route(req,res,url);
    if (!res.hasHeader('Content-Type')) res.setHeader('Content-Type','application/json; charset=utf-8');
    res.end(typeof result==='string' ? result : JSON.stringify(result));
  } catch (error) {
    const conflict = error.code === 'ERR_SQLITE_ERROR' && /UNIQUE constraint failed/.test(error.message);
    res.statusCode = error.status ?? (conflict ? 409 : 500);
    if (res.statusCode === 500) console.error('Erreur serveur V6 (' + (error.code ?? 'interne') + ').');
    res.setHeader('Content-Type','application/json; charset=utf-8');
    res.end(JSON.stringify({ error: error.status ? error.message : conflict ? 'Cette donnée existe déjà' : 'Erreur interne' }));
  }
});
server.listen(port, process.env.V6_BIND ?? '0.0.0.0');
const apiPort = Number(process.env.V61_API_PORT ?? 0);
const apiOrigin = new URL(process.env.V61_API_ORIGIN ?? 'http://127.0.0.1:21227');
let clientApi;
if (apiPort) {
  if (!Number.isInteger(apiPort) || apiPort<1 || apiPort>65535 || apiPort===port ||
      apiOrigin.href!==apiOrigin.origin+'/' || apiOrigin.username || apiOrigin.password ||
      (apiOrigin.protocol!=='https:' && !(apiOrigin.protocol==='http:' && lab && validLabHost(apiOrigin.hostname))))
    throw Error('Invalid client API configuration');
  const limits = new Map();
  const allow = (process.env.V61_API_ALLOWED_IPS ?? '').split(',').map(ip=>ip.trim()).filter(Boolean);
  clientApi = httpServer({ headersTimeout:5000,requestTimeout:10000,maxHeaderSize:4096,maxConnections:100 },async (req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    try {
      if (req.headers.host!==apiOrigin.host || req.headers.origin || req.headers['sec-fetch-site']) forbidden();
      if (req.method!=='POST' || !clientPaths.has(req.url)) missing();
      const ip = req.socket.remoteAddress?.replace(/^::ffff:/,'');
      if (allow.length && !allow.includes(ip)) forbidden();
      const time = Date.now();
      for (const [key,item] of limits) if (item.until<time) limits.delete(key);
      if (limits.size>=512 && !limits.has(ip)) check.limited();
      const item = limits.get(ip) ?? { until:time+60000,count:0 };
      limits.set(ip,item);
      if (++item.count>240) check.limited();
      if (req.url==='/api/sysinfo_ver' && ((Number(req.headers['content-length'] ?? 0)>0) || req.headers['transfer-encoding']))
        bad('Corps vide requis');
      const data = req.url==='/api/sysinfo_ver' ? null : await body(req,32768,true);
      const result = ingest(db,req.url,data,dataSnapshot(),check);
      if (result===null) throw new HttpError(409,'Déclaration incohérente');
      const json = typeof result !== 'string';
      res.setHeader('Content-Type',json?'application/json':'text/plain; charset=utf-8');
      res.end(json?JSON.stringify(result):result);
    } catch (error) {
      res.statusCode = error.status ?? 500;
      if (res.statusCode===500) console.error('Erreur API cliente');
      res.setHeader('Content-Type','application/json');
      res.end(JSON.stringify({ error:error.status?error.message:'Erreur interne' }));
    }
  });
  clientApi.maxConnections = 100;
  clientApi.listen(apiPort,process.env.V6_BIND ?? '0.0.0.0');
}
for (const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>{
  clearInterval(refreshTimer);
  clearInterval(pruneTimer);
  clientApi?.close();
  server.close(()=>db.close());
});
