import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from 'node:crypto';
import { generateSecret, generate, generateURI } from 'otplib';
import QRCode from 'qrcode';
import { boundedText } from './io.mjs';
import { record, sessionHash, transaction } from './store.mjs';
import { settings } from './history.mjs';

const stepMs = 30000;
const value = process.env.V61_MFA_KEY_FILE;
const hex = value ? boundedText(value,128).trim() : '';
if (value && !/^[0-9a-f]{64}$/i.test(hex)) throw Error('Invalid MFA encryption key');
const key = hex ? Buffer.from(hex,'hex') : null;

const seal = (seed,id) => {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm',key,nonce);
  cipher.setAAD(Buffer.from(String(id)));
  const encrypted = Buffer.concat([cipher.update(seed,'utf8'),cipher.final()]);
  return Buffer.concat([nonce,cipher.getAuthTag(),encrypted]).toString('base64');
};

const unseal = (text,id) => {
  const state = Buffer.from(text,'base64');
  const cipher = createDecipheriv('aes-256-gcm',key,state.subarray(0,12));
  cipher.setAAD(Buffer.from(String(id)));
  cipher.setAuthTag(state.subarray(12,28));
  return Buffer.concat([cipher.update(state.subarray(28)),cipher.final()]).toString('utf8');
};

export const mfaActive = (db,id) => Boolean(db.prepare('SELECT 1 FROM user_mfa WHERE user_id=? AND active=1').get(id));
export const mfaStatus = (db,id) => ({ available:Boolean(key), active:mfaActive(db,id), required:Boolean(settings(db).require_mfa) });

async function validSlot(seed,code) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  const current = Math.floor(Date.now()/stepMs);
  for (const slot of [current,current-1,current+1]) {
    const expected = await generate({ secret:seed,epoch:slot*(stepMs/1000) });
    if (timingSafeEqual(Buffer.from(expected),Buffer.from(code))) return slot;
  }
  return null;
}

export async function verifyFactor(db,id,code) {
  if (!key || typeof code !== 'string') return false;
  const current = db.prepare('SELECT seed,last_slot FROM user_mfa WHERE user_id=? AND active=1').get(id);
  if (!current) return false;
  const recovery = code.toLowerCase().replaceAll('-','');
  if (/^[a-f0-9]{24}$/.test(recovery))
    return Boolean(db.prepare(`DELETE FROM recovery WHERE user_id=? AND code_hash=?
      AND EXISTS(SELECT 1 FROM user_mfa WHERE user_id=? AND active=1 AND seed=?)`)
      .run(id,sessionHash(recovery),id,current.seed).changes);
  const slot = await validSlot(unseal(current.seed,id),code);
  return slot !== null && Boolean(db.prepare(`UPDATE user_mfa SET last_slot=?
    WHERE user_id=? AND active=1 AND seed=? AND last_slot<?`).run(slot,id,current.seed,slot).changes);
}

export async function startEnrollment(db,user,recheck,check) {
  if (!key) check.unavailable('Clé de chiffrement MFA absente');
  if (mfaActive(db,user.id)) check.bad('Le MFA est déjà actif');
  const seed = generateSecret();
  const uri = generateURI({ issuer:'Sindora LAB',label:user.login,secret:seed });
  const image = await QRCode.toDataURL(uri,{ width:256, margin:2 });
  recheck();
  if (mfaActive(db,user.id)) check.bad('Le MFA est déjà actif');
  db.prepare(`INSERT INTO user_mfa(user_id,seed,created) VALUES (?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET seed=excluded.seed,created=excluded.created,last_slot=-1`)
    .run(user.id,seal(seed,user.id),Date.now());
  record(db,user.login,'mfa_enrollment_started');
  return { image, secret:seed };
}

export async function finishEnrollment(db,user,code,recheck,check) {
  if (!key) check.unavailable('Clé de chiffrement MFA absente');
  const state = db.prepare('SELECT * FROM user_mfa WHERE user_id=? AND active=0').get(user.id);
  if (!state || Date.now()-state.created>900000) check.bad('Enrôlement expiré');
  const slot = await validSlot(unseal(state.seed,user.id),code);
  recheck();
  if (slot === null) {
    record(db,user.login,'mfa_enrollment_rejected');
    check.bad('Code MFA invalide');
  }
  return transaction(db,()=>{
    if (!db.prepare('UPDATE user_mfa SET active=1,last_slot=? WHERE user_id=? AND seed=? AND active=0')
      .run(slot,user.id,state.seed).changes) check.bad('Enrôlement déjà modifié');
    const codes = Array.from({length:10},()=>randomBytes(12).toString('hex'));
    const insert = db.prepare('INSERT INTO recovery VALUES (?,?)');
    for (const item of codes) insert.run(user.id,sessionHash(item));
    db.prepare('DELETE FROM sessions WHERE user_id=? AND hash<>?').run(user.id,user.hash);
    record(db,user.login,'mfa_enabled');
    return { codes:codes.map(item=>item.match(/.{4}/g).join('-')) };
  });
}
