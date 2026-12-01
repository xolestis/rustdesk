import { companyAccess, companyOf } from './organization.mjs';
import { validId } from './native.mjs';

export const settings = db => db.prepare('SELECT retention,require_mfa FROM settings WHERE singleton=1').get();
export function append(db,{ at = Date.now(), key = null, category, kind, source, device = null,
  company = companyOf(db,device), actor = null, related = null, payload = {} }) {
  return db.prepare(`INSERT INTO events(event_key,at,category,kind,source,device,company_id,actor,related,payload)
    VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(event_key) DO NOTHING`)
    .run(key,at,category,kind,source,device,company,actor,related,JSON.stringify(payload));
}

export function prune(db) {
  const cutoff = Date.now() - settings(db).retention * 86400000;
  db.prepare('DELETE FROM events WHERE at < ?').run(cutoff);
  db.prepare('DELETE FROM client_state WHERE coalesce(max(sys_at,heartbeat),sys_at,heartbeat,0) < ?').run(cutoff);
  db.prepare('DELETE FROM user_mfa WHERE active=0 AND created < ?').run(Date.now()-900000);
}

export const labels = {
  launch:'Demande de connexion', conn_new:'Ouverture de transport déclarée', conn_authorized:'Autorisation de connexion déclarée',
  conn_closed:'Fin déclarée par le client', relay_requested:'Demande de relais observée',
  relay_paired:'Flux relais appairés', relay_closed:'Fin du flux relais observée', transfer_reported:'Transfert déclaré',
};

const categories = ['session','transfer','native','client','auth','administration','security'];
export function query(db,user,params,check,{ id = null, limit = 50, cutoff = false } = {}) {
  const where = [];
  const args = [];
  const add = (sql,value) => { where.push(sql); args.push(value); };
  if (user.role !== 'admin') {
    add('EXISTS(SELECT 1 FROM grants WHERE user_id=? AND company_id=e.company_id)',user.id);
    where.push("e.category IN ('session','transfer','native','client')");
  }
  if (id !== null) add('e.id=?',id);
  const category = params.get('category');
  const source = params.get('source');
  const device = params.get('device');
  const company = params.get('company');
  const search = params.get('q');
  if (category) {
    if (!categories.includes(category)) check.bad('Catégorie invalide');
    add('e.category=?',category);
  }
  if (source) add('e.source=?',check.cleanText(source,32));
  if (device) {
    if (!validId(device)) check.bad('Identifiant invalide');
    add('e.device=?',device);
  }
  if (company) {
    const number = Number(company);
    if (!Number.isSafeInteger(number) || number < 1) check.bad('Entreprise invalide');
    add('e.company_id=?',number);
  }
  for (const [param,operator] of [['from','>='],['to','<=']]) {
    const value = params.get(param);
    if (!value) continue;
    const time = Date.parse(value);
    if (!Number.isFinite(time)) check.bad('Date invalide');
    add('e.at '+operator+' ?', param==='to' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? time + 86399999 : time);
  }
  if (search) {
    const value = check.cleanText(search,100);
    const payloadSearch = user.role==='admin' ? "||' '||e.payload" : '';
    add("instr(lower(coalesce(e.device,'')||' '||coalesce(c.name,'')||' '||e.kind||' '||e.source||' '||coalesce(e.actor,'')"+payloadSearch+"),lower(?))>0",value);
  }
  if (cutoff) add('e.at >= ?',Date.now()-settings(db).retention*86400000);
  const offset = Number(params.get('offset') ?? 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000) check.bad('Page invalide');
  const rows = db.prepare(`SELECT e.*,c.name company FROM events e LEFT JOIN companies c ON c.id=e.company_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY e.at DESC,e.id DESC LIMIT ? OFFSET ?`)
    .all(...args,limit + 1,offset);
  const notes = db.prepare(`SELECT actor,at,note FROM intervention_notes WHERE event_id=? ORDER BY id DESC LIMIT 50`);
  const siblings = db.prepare(`SELECT kind,at FROM events WHERE device=? AND related=? AND company_id IS ?
    AND at BETWEEN ? AND ? AND kind IN ('conn_authorized','conn_closed') ORDER BY at,id LIMIT 80`);
  const items = rows.slice(0,limit).map(({ event_key, related, ...row })=>{
    const out = { ...row, label:labels[row.kind] ?? row.kind, payload:JSON.parse(row.payload) };
    if (user.role!=='admin') {
      for (const field of ['destination','sourcePeer']) {
        const peer = out.payload[field];
        if (peer && peer!==row.device && !companyAccess(db,user,companyOf(db,peer))) out.payload[field]=null;
      }
    }
    if (row.source === 'rustdesk-client') out.reliability = 'Déclaré · émetteur non authentifié';
    else if (row.source !== 'console') out.reliability = 'Observé · source OSS';
    else out.reliability = 'Action console enregistrée';
    if (row.category === 'session') {
      out.notes = notes.all(row.id);
      if (row.kind === 'conn_authorized' && related) {
        const following = siblings.all(row.device,related,row.company_id,row.at,row.at+86400000)
          .filter(event=>event.at>row.at);
        if (following[0]?.kind === 'conn_closed') out.declaredEnd = following[0].at;
      }
    }
    return out;
  });
  return { items,next:rows.length > limit ? offset+limit : null };
}

export function note(db,user,id,body,check) {
  check.fields(body,'note');
  const event = query(db,user,new URLSearchParams(),check,{ id,limit:1,cutoff:true }).items[0];
  if (!event || event.category !== 'session') check.missing();
  const comment = check.cleanText(body.note,1000,true,true);
  db.prepare('INSERT INTO intervention_notes(event_id,at,actor,note) VALUES (?,?,?,?)')
    .run(id,Date.now(),user.login,comment);
  return { ok:true };
}

export function csv(rows) {
  const columns = ['at','category','kind','source','reliability','device','company','actor','payload'];
  const quoted = value => {
    let text = String(value ?? '');
    if (/^\s*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"','""') + '"';
  };
  return columns.join(',') + '\r\n' + rows.map(row=>columns.map(name=>
    quoted(name === 'payload' ? JSON.stringify(row[name]) : name === 'at' ? new Date(row.at).toISOString() : row[name])).join(',')).join('\r\n')+'\r\n';
}

export function absorbNative(db,snapshot) {
  const cutoff = Date.now()-settings(db).retention*86400000;
  for (const event of snapshot.events ?? []) {
    const at = Date.parse(event.at);
    if (!Number.isFinite(at) || !event.id || at < cutoff) continue;
    append(db,{ at,key:'oss:'+event.id,category:['relay_paired','relay_requested','relay_closed'].includes(event.kind) ? 'session' : 'native',
      kind:event.kind,source:event.source,device:event.device ?? null,payload:{ target:event.label, transport:event.source==='hbbr'?'relay':null } });
  }
}
