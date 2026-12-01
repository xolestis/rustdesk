import { companyOf, companyAccess, getCompanies, inventory, changeCompany, changeDevices, changeGrants } from './organization.mjs';
import { append, query, note, csv, settings, prune } from './history.mjs';
import { mfaActive,mfaStatus,startEnrollment,finishEnrollment,verifyFactor } from './mfa.mjs';
import { record, transaction } from './store.mjs';
import { validId } from './native.mjs';

export function visibility(db,user,id) {
  return companyAccess(db,user,companyOf(db,id));
}

const mfaAttempts = new Map();
function limitMfa(user,check) {
  const now = Date.now();
  for (const [id,state] of mfaAttempts) if (state.until<now) mfaAttempts.delete(id);
  const state = mfaAttempts.get(user.id) ?? { count:0,until:now+60000 };
  mfaAttempts.set(user.id,state);
  if (++state.count>8) check.limited();
}

export async function route61({ db, req, res, url, user, read, snapshot, current, check }) {
  const path = url.pathname;
  const queryParams = url.searchParams;
  const method = req.method;
  const admin = () => check.requireAdmin(user);
  const readCurrent = async () => {
    const data = await read(req);
    current();
    return data;
  };
  if (path === '/api/mfa' && method === 'GET') return mfaStatus(db,user.id);
  if (path === '/api/mfa/enroll' && method === 'POST') {
    limitMfa(user,check);
    return startEnrollment(db,user,current,check);
  }
  if (path === '/api/mfa/confirm' && method === 'POST') {
    limitMfa(user,check);
    const data = await readCurrent();
    check.fields(data,'code');
    return finishEnrollment(db,user,data.code,current,check);
  }
  let match = path.match(/^\/api\/mfa\/reset\/(\d{1,9})$/);
  if (match && method === 'POST') {
    admin();
    limitMfa(user,check);
    const data = await readCurrent();
    check.fields(data,'code');
    const target = Number(match[1]);
    if (target === user.id) check.bad('Une autre administratrice ou un autre administrateur est requis');
    if (!db.prepare('SELECT id FROM users WHERE id=?').get(target)) check.missing();
    if (!await verifyFactor(db,user.id,data.code)) {
      record(db,user.login,'mfa_reset_rejected');
      check.forbidden();
    }
    current();
    transaction(db,()=>{
      db.prepare('DELETE FROM user_mfa WHERE user_id=?').run(target);
      db.prepare('DELETE FROM recovery WHERE user_id=?').run(target);
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(target);
      record(db,user.login,'mfa_reset',String(target));
    });
    return { ok:true };
  }
  if (path === '/api/companies' && method === 'GET') return getCompanies(db,user);
  match = path.match(/^\/api\/companies(?:\/(\d{1,9}))?$/);
  if (match && ((!match[1] && method === 'POST') || (match[1] && method === 'PATCH'))) {
    admin();
    return changeCompany(db,user,match[1] ? Number(match[1]) : null,await readCurrent(),check);
  }
  if (path === '/api/devices' && method === 'GET') return inventory(db,user,snapshot(),queryParams.get('archived')==='1');
  if (path === '/api/devices' && method === 'PATCH') {
    admin();
    return changeDevices(db,user,await readCurrent(),snapshot,check);
  }
  match = path.match(/^\/api\/devices\/([A-Za-z0-9_-]{1,100})(\/launch)?$/);
  if (match && ((match[2] && method==='POST') || (!match[2] && method==='GET'))) {
    const state = snapshot();
    const item = inventory(db,user,{ ...state,peers:state.peers.filter(p=>p.id===match[1]) },!match[2])[0];
    if (!item) check.missing();
    if (!match[2]) return item;
    append(db,{ category:'session',kind:'launch',source:'console',device:item.id,actor:user.login });
    return { uri:'rustdesk://connect/'+encodeURIComponent(item.id) };
  }
  match = path.match(/^\/api\/history(?:\/(\d{1,9})\/notes)?$/);
  if (match?.[1] && method==='POST') return note(db,user,Number(match[1]),await readCurrent(),check);
  if (match && !match[1] && method === 'GET') return query(db,user,queryParams,check,{ cutoff:true });
  if (path==='/api/journal.csv' && method==='GET') {
    const out = query(db,user,queryParams,check,{ limit:5000,cutoff:true });
    res.setHeader('Content-Type','text/csv; charset=utf-8');
    res.setHeader('Content-Disposition','attachment; filename="journal-sindora.csv"');
    if (out.next!==null) res.setHeader('X-Sindora-Next-Offset',String(out.next));
    return csv(out.items);
  }
  if (path === '/api/settings' && method === 'GET') { admin(); return settings(db); }
  if (path === '/api/settings' && method === 'PATCH') {
    admin();
    const update = await readCurrent();
    check.fields(update,'retention','require_mfa');
    const currentSettings = settings(db);
    if (update.retention!==undefined && (!Number.isInteger(update.retention) || update.retention<1 || update.retention>365))
      check.bad('La rétention doit être comprise entre 1 et 365 jours');
    if (update.require_mfa!==undefined && typeof update.require_mfa!=='boolean') check.bad('Politique MFA invalide');
    if (update.require_mfa!==undefined && Boolean(currentSettings.require_mfa)!==update.require_mfa) {
      if (!mfaActive(db,user.id)) check.bad('Active ton MFA avant de changer la politique');
    }
    transaction(db,()=>{
      const requireMfa = Number(update.require_mfa ?? currentSettings.require_mfa);
      db.prepare('UPDATE settings SET retention=?,require_mfa=? WHERE singleton=1').run(update.retention??currentSettings.retention,requireMfa);
      if (currentSettings.require_mfa!==requireMfa) db.prepare('DELETE FROM sessions').run();
      record(db,user.login,'settings_changed');
    });
    prune(db);
    return { ok:true, reauthenticate:currentSettings.require_mfa!==Number(update.require_mfa??currentSettings.require_mfa) };
  }
  check.missing();
}
