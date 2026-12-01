import { createHash } from 'node:crypto';
import { basename } from 'node:path';
import { append } from './history.mjs';
import { validId } from './native.mjs';
import { transaction } from './store.mjs';

export const clientPaths = new Set(['/api/sysinfo','/api/sysinfo_ver','/api/heartbeat','/api/audit/conn','/api/audit/file','/api/audit/alarm']);
const digest = value => createHash('sha256').update(value).digest('hex');
const short = (value,max) => typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g,'').slice(0,max) : null;
const int = value => Number.isSafeInteger(value) && value>=0 ? value : null;
const idOrNull = value => validId(value) ? value : null;
const base = value => basename((short(value,1024) ?? '').replaceAll('\\','/')).slice(0,255) || null;

export function ingest(db,path,data,snapshot,check) {
  if (path === '/api/sysinfo_ver') return '1';
  if (!data || typeof data !== 'object' || Array.isArray(data) || !validId(data.id) ||
      typeof data.uuid !== 'string' || !/^[A-Za-z0-9+/_=-]{4,256}$/.test(data.uuid)) check.bad('Identifiant de déclaration invalide');
  const device = data.id;
  const reporter = digest(data.uuid);
  const known = snapshot.registry.fresh && snapshot.peers.some(peer=>peer.id===device);
  if (!known) {
    if (path === '/api/sysinfo') return 'ID_NOT_FOUND';
    if (path === '/api/heartbeat') return {};
    check.invalidPeer();
  }
  const time = Date.now();
  return transaction(db,()=>{
    const old = db.prepare('SELECT reporter FROM client_state WHERE device=?').get(device);
    if (old && old.reporter !== reporter) {
      append(db,{ key:'collision:'+device+':'+Math.floor(time/300000), category:'security',
        kind:'reporter_conflict',source:'rustdesk-client',device });
      return null;
    }
    if (!old) db.prepare('INSERT INTO client_state(device,reporter) VALUES (?,?)').run(device,reporter);
    if (path === '/api/sysinfo') {
      db.prepare('UPDATE client_state SET hostname=?,os=?,version=?,sys_at=? WHERE device=?')
        .run(short(data.hostname,150),short(data.os,200),short(data.version,64),time,device);
      append(db,{ key:'sysinfo:'+device+':'+Math.floor(time/300000),category:'client',kind:'sysinfo',source:'rustdesk-client',device });
      return 'SYSINFO_UPDATED';
    }
    if (path === '/api/heartbeat') {
      db.prepare('UPDATE client_state SET heartbeat=? WHERE device=?').run(time,device);
      append(db,{ key:'heartbeat:'+device+':'+Math.floor(time/900000),category:'client',kind:'heartbeat',source:'rustdesk-client',device });
      return {};
    }
    const route = path.split('/').at(-1);
    const connection = int(data.conn_id);
    const related = connection === null ? null : digest(reporter+':'+connection);
    const nonce = typeof data.nonce === 'string' && /^[a-z0-9-]{8,64}$/i.test(data.nonce) ? data.nonce : null;
    const key = nonce ? 'client:'+digest(route+':'+device+':'+reporter+':'+nonce) : null;
    const common = { key,source:'rustdesk-client',device,related,at:time };
    if (route === 'conn') {
      const session = int(data.session_id);
      const peer = idOrNull(data.peer?.[0]);
      const type = int(data.type);
      if (data.note !== undefined) check.bad('Notes disponibles dans la console');
      const kind = data.action==='new' ? 'conn_new' : data.action==='close' ? 'conn_closed' :
        (peer && type !== null && type <= 4 && (data.action === undefined || data.action === '')) ? 'conn_authorized' : null;
      if (!kind || (session===null && connection===null)) check.bad('Événement de connexion invalide');
      append(db,{ ...common,category:'session',kind,payload:{ destination:device,sourcePeer:peer,
        type:type !== null && type <= 4 ? type : null, transport:null, result:kind==='conn_authorized'?'Autorisation déclarée':null } });
    } else if (route === 'file') {
      if (![0,1].includes(data.type) || !idOrNull(data.peer_id) || typeof data.is_file !== 'boolean') check.bad('Transfert invalide');
      let info = {};
      if (typeof data.info === 'string') {
        try { info = JSON.parse(data.info); } catch { check.bad('Métadonnées de transfert invalides'); }
      }
      const raw = Array.isArray(info?.files) ? info.files.slice(0,10) : [];
      const files = raw.filter(item=>Array.isArray(item) && typeof item[0]==='string')
        .map(([name,size])=>({ name:base(name) ?? (data.is_file ? base(data.path) : null), size:int(size) }));
      const [sourcePeer,destination] = data.type===0 ? [device,data.peer_id] : [data.peer_id,device];
      append(db,{ ...common,category:'transfer',kind:'transfer_reported',payload:{
        sourcePeer,destination,direction:data.type===0?'Sortie du poste contrôlé':'Entrée sur le poste contrôlé',
        files,count:int(info?.num),mode:data.path==='Remote print'?'Impression distante':null,result:null,
      } });
    } else {
      const type = int(data.typ);
      if (type===null || type>10) check.bad('Alarme invalide');
      append(db,{ ...common,category:'security',kind:'client_alarm',payload:{ type } });
    }
    return '';
  });
}
