import { transaction, record } from './store.mjs';
import { validId } from './native.mjs';

export const companyAccess = (db,user,company) => user.role === 'admin' ||
  (company != null && Boolean(db.prepare('SELECT 1 FROM grants WHERE user_id=? AND company_id=?').get(user.id,company)));

export function getCompanies(db,user) {
  return db.prepare(`SELECT c.*, (SELECT count(*) FROM devices WHERE company_id=c.id) devices FROM companies c
    WHERE ? OR EXISTS(SELECT 1 FROM grants WHERE company_id=c.id AND user_id=?) ORDER BY archived,name`)
    .all(user.role === 'admin' ? 1 : 0,user.id);
}

export const metadata = (db,id) => db.prepare('SELECT * FROM devices WHERE id=?').get(id);
export const companyOf = (db,id) => metadata(db,id)?.company_id ?? null;

export function inventory(db,user,snapshot,includeArchived = false) {
  const assigned = new Map(db.prepare('SELECT d.*,c.name AS company,c.archived AS company_archived FROM devices d LEFT JOIN companies c ON c.id=d.company_id')
    .all().map(row=>[row.id,row]));
  const scope = new Set(getCompanies(db,user).map(c=>c.id));
  const readState = db.prepare('SELECT hostname,os,version,sys_at,heartbeat FROM client_state WHERE device=?');
  return snapshot.peers.flatMap(peer=>{
    const item = assigned.get(peer.id) ?? { company_id:null,alias:'',notes:'',archived:0 };
    if ((user.role !== 'admin' && !scope.has(item.company_id)) || (!includeArchived && (item.archived || item.company_archived))) return [];
    return [{ ...peer,...item, system:readState.get(peer.id) ?? null }];
  });
}

export function changeCompany(db,user,id,data,check) {
  const { fields, cleanText, bad, missing } = check;
  fields(data,'name','notes','archived');
  const current = id == null ? null : db.prepare('SELECT * FROM companies WHERE id=?').get(id);
  if (id != null && !current) missing();
  const name = cleanText(data.name ?? current?.name,100,true);
  const notes = cleanText(data.notes ?? current?.notes ?? '',2000,false,true);
  if (data.archived !== undefined && typeof data.archived !== 'boolean') bad('État invalide');
  const archived = Number(data.archived ?? current?.archived ?? 0);
  return transaction(db,()=>{
    const result = current ? db.prepare('UPDATE companies SET name=?,notes=?,archived=? WHERE id=?').run(name,notes,archived,id)
      : db.prepare('INSERT INTO companies(name,notes,archived) VALUES (?,?,?)').run(name,notes,archived);
    const company = id ?? Number(result.lastInsertRowid);
    db.prepare(`INSERT INTO events(at,category,kind,source,company_id,actor,payload)
      VALUES (?,'administration','company_saved','console',?,?,?)`).run(Date.now(),company,user.login,JSON.stringify({ target:name,archived }));
    return { id:company };
  });
}

export function changeDevices(db,user,data,findNative,check) {
  const { fields, cleanText, bad, missing } = check;
  fields(data,'ids','company_id','alias','notes','archived');
  if (!Array.isArray(data.ids) || !data.ids.length || data.ids.length > 200 ||
      !data.ids.every(validId) || new Set(data.ids).size !== data.ids.length) bad('Identifiants invalides');
  if (data.ids.length > 1 && (data.alias !== undefined || data.notes !== undefined)) bad('Modification individuelle requise');
  if (data.archived !== undefined && typeof data.archived !== 'boolean') bad('État invalide');
  if (data.company_id !== undefined && data.company_id !== null &&
      (!Number.isSafeInteger(data.company_id) || !db.prepare('SELECT 1 FROM companies WHERE id=? AND archived=0').get(data.company_id)))
    bad('Entreprise active introuvable');
  const peers = new Set(findNative().peers.map(p=>p.id));
  for (const id of data.ids) if (!peers.has(id)) missing();
  return transaction(db,()=>{
    for (const id of data.ids) {
      const current = metadata(db,id);
      const company = data.company_id === undefined ? current?.company_id ?? null : data.company_id;
      const alias = cleanText(data.alias ?? current?.alias ?? '',100);
      const notes = cleanText(data.notes ?? current?.notes ?? '',4000,false,true);
      const archived = Number(data.archived ?? current?.archived ?? 0);
      db.prepare(`INSERT INTO devices(id,company_id,alias,notes,archived) VALUES (?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET company_id=excluded.company_id,alias=excluded.alias,notes=excluded.notes,archived=excluded.archived`)
        .run(id,company,alias,notes,archived);
      db.prepare(`INSERT INTO events(at,category,kind,source,device,company_id,actor,payload)
        VALUES (?,'administration','device_saved','console',?,?,?,?)`).run(Date.now(),id,company,user.login,JSON.stringify({ archived }));
    }
    return { count:data.ids.length };
  });
}

export function changeGrants(db,user,id,list,check) {
  if (!Array.isArray(list) || list.length > 300 || new Set(list).size !== list.length ||
      !list.every(company=>Number.isSafeInteger(company) && db.prepare('SELECT 1 FROM companies WHERE id=?').get(company)))
    check.bad('Entreprises invalides');
  if (!db.prepare('SELECT 1 FROM users WHERE id=?').get(id)) check.missing();
  transaction(db,()=>{
    db.prepare('DELETE FROM grants WHERE user_id=?').run(id);
    const add = db.prepare('INSERT INTO grants VALUES (?,?)');
    for (const company of list) add.run(id,company);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
    record(db,user.login,'grants_changed',String(id));
  });
  return { ok:true };
}
