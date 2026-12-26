import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Database } from './db.ts';
import { fail } from './errors.ts';

export const SESSION_COOKIE='skintandem_session';
/** S26-K (ADR-019): half a year (Marc, S26-AG) only for whoever ticks "Remember me". Otherwise the cookie goes with the browser, and this is the limit. */
export const SHORT_SESSION_TTL_SECONDS=7*86400;
export const SESSION_TTL_SECONDS=180*86400; // S06-J, S26-AG: 180 days, absolute, no implicit extension (ADR-003). "Sign out everywhere" revokes them all.
export type SessionIdentity={actor:string;csrfToken:string;expiresAt:string};
export type IssuedSession=SessionIdentity & {sessionToken:string;remember:boolean};
export type SessionMode='DEMO'|'STEAM'|'DISABLED';
export type VerifiedSteamAccount={verification:'VERIFIED';actor:string;steamId64:string;remember?:boolean};
const DEMO_ACTORS=new Set(['alice','bob','charlie','mod','mod2']);
const TOKEN_PATTERN=/^[A-Za-z0-9_-]{43}$/;
const HEX_PATTERN=/^[0-9a-f]{64}$/;
function validToken(value:unknown):value is string {
 return typeof value==='string' && TOKEN_PATTERN.test(value) && Buffer.from(value,'base64url').toString('base64url')===value;
}
function isIndividualSteamId(value:string){if(typeof value!=='string'||!/^\d{17}$/.test(value))return false;const n=BigInt(value);return n>76561197960265728n&&n<=76561202255233023n}
function hash(value:string) {return createHash('sha256').update(value,'utf8').digest('hex')}
// Deterministic, domain-separated derivation permits an authenticated read-only
// endpoint to restore the CSRF token after SPA reload, without storing plaintext
// or rotating the CSRF value on each read. The secret key is the random session
// token received via HttpOnly cookie, never a user ID or client-supplied header.
function deriveCsrf(token:string) {
 return createHmac('sha256',Buffer.from(token,'base64url')).update('SkinTandem/session-csrf/v1','utf8').digest('base64url');
}
function equalHash(a:unknown,b:unknown) {
 return typeof a==='string'&&typeof b==='string'&&HEX_PATTERN.test(a)&&HEX_PATTERN.test(b)
  &&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
}
type StoredSession={actor_id:string;csrf_hash:string;expires_at:Date|string};

export class SessionService {
 constructor(private readonly db:Database,private readonly mode:SessionMode,private readonly clock:()=>Date=()=>new Date()){}

 // Local login is deliberately a separate path from provider-confirmed identities.
 async issue(actor:string,previousToken?:string):Promise<IssuedSession>{
  if(this.mode!=='DEMO')fail(403,'DEMO_DISABLED','Demo sessions are not available');
  if(!DEMO_ACTORS.has(actor))fail(401,'INVALID_DEMO_ACCOUNT','Unknown demo account');
  return this.issueFor({actor,mode:'DEMO'},previousToken);
 }

 // INTERNAL ONLY: the account is the result of the trusted, server-side
 // onboarding coordinator. Never deserialize this object from HTTP. The
 // database also has to contain the matching verified identity.
 async issueSteam(account:VerifiedSteamAccount,previousToken?:string):Promise<IssuedSession>{
  if(this.mode!=='STEAM')fail(403,'STEAM_LOGIN_DISABLED','Verified Steam sessions are not available');
  if(account.verification!=='VERIFIED'||DEMO_ACTORS.has(account.actor)||!isIndividualSteamId(account.steamId64))fail(401,'INVALID_STEAM_ACCOUNT','Verified Steam identity required');
  return this.issueFor({actor:account.actor,mode:'STEAM',steamId64:account.steamId64,remember:account.remember===true},previousToken);
 }

 private async issueFor(account:{actor:string;mode:'DEMO'}|{actor:string;mode:'STEAM';steamId64:string;remember:boolean},previousToken?:string):Promise<IssuedSession>{
  const now=this.clock().toISOString();
  const remember=account.mode==='DEMO'||account.remember;
  const expiresAt=new Date(Date.parse(now)+(remember?SESSION_TTL_SECONDS:SHORT_SESSION_TTL_SECONDS)*1000).toISOString();
  const sessionToken=randomBytes(32).toString('base64url');
  const csrfToken=deriveCsrf(sessionToken);
  await this.db.transaction(async q=>{
   const user=account.mode==='DEMO'
     ?await q.query('SELECT id FROM users WHERE id=$1 AND steam_id IS NULL AND identity_verified=false',[account.actor])
     :await q.query('SELECT id FROM users WHERE id=$1 AND steam_id=$2 AND identity_verified=true',[account.actor,account.steamId64]);
   if(user.length!==1)fail(401,account.mode==='DEMO'?'INVALID_DEMO_ACCOUNT':'INVALID_STEAM_ACCOUNT','Unknown or unverified account');
   // Both session kinds are isolated; switching a session atomically revokes it.
   if(validToken(previousToken))await q.query('UPDATE app_sessions SET revoked_at=$2 WHERE session_hash=$1 AND revoked_at IS NULL AND auth_mode=$3',[hash(previousToken),now,account.mode]);
   await q.query('INSERT INTO app_sessions(session_hash,csrf_hash,actor_id,created_at,expires_at,auth_mode) VALUES($1,$2,$3,$4,$5,$6)',[hash(sessionToken),hash(csrfToken),account.actor,now,expiresAt,account.mode]);
  });
  return {actor:account.actor,sessionToken,csrfToken,expiresAt,remember};
 }

 // Identity derives solely from the server-side session row; no actor supplied
 // by a browser header, query string or body is accepted here.
 async resolve(sessionToken:string|undefined):Promise<SessionIdentity|null>{
  if(this.mode==='DISABLED'||!validToken(sessionToken))return null;
  const [row]=await this.db.query<StoredSession>(`SELECT s.actor_id,s.csrf_hash,s.expires_at FROM app_sessions s JOIN users u ON u.id=s.actor_id
   WHERE s.session_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>$2 AND s.auth_mode=$3
   AND (($3='DEMO' AND u.steam_id IS NULL AND u.identity_verified=false) OR ($3='STEAM' AND u.steam_id IS NOT NULL AND u.identity_verified=true))`,[hash(sessionToken),this.clock().toISOString(),this.mode]);
  if(!row||(this.mode==='DEMO'?!DEMO_ACTORS.has(row.actor_id):DEMO_ACTORS.has(row.actor_id)))return null;
  const csrfToken=deriveCsrf(sessionToken);
  if(!equalHash(hash(csrfToken),row.csrf_hash))return null;
  return {actor:row.actor_id,csrfToken,expiresAt:new Date(row.expires_at).toISOString()};
 }

 async verifyCsrf(sessionToken:string|undefined,csrfToken:string|undefined):Promise<SessionIdentity>{
  const session=await this.resolve(sessionToken);
  if(!session)fail(401,'AUTHENTICATION_REQUIRED','Sign in to continue');
  if(!validToken(csrfToken)||!equalHash(hash(csrfToken),hash(session.csrfToken)))fail(403,'CSRF_INVALID','Missing or invalid CSRF token');
  return session;
 }

 /** S06-J: every open session of the account, this one included. */
 async revokeAll(actor:string):Promise<void>{
  await this.db.query('UPDATE app_sessions SET revoked_at=$2 WHERE actor_id=$1 AND revoked_at IS NULL AND auth_mode=$3',[actor,this.clock().toISOString(),this.mode]);
  // S16-D: "sign out everywhere" also disconnects the browser extension.
  await this.db.query('DELETE FROM extension_tokens WHERE user_id=$1',[actor]);
 }

 async revoke(sessionToken:string|undefined):Promise<void>{
  if(this.mode==='DISABLED'||!validToken(sessionToken))return;
  await this.db.query('UPDATE app_sessions SET revoked_at=$2 WHERE session_hash=$1 AND revoked_at IS NULL AND auth_mode=$3',[hash(sessionToken),this.clock().toISOString(),this.mode]);
 }
}
