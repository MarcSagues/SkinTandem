import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { connectDb,migrate,type Database } from '../src/db.ts';
import { ApiError } from '../src/errors.ts';
import { SessionService,SESSION_TTL_SECONDS } from '../src/session.ts';
import { testConfig } from './db-target.ts';

const digest=(token:string)=>createHash('sha256').update(token,'utf8').digest('hex');
const isApiError=(code:string,status:number)=>(err:unknown)=>err instanceof ApiError&&err.code===code&&err.status===status;
async function fixture(fn:(db:Database,service:SessionService,advance:(ms:number)=>void)=>Promise<void>){
 const config=await testConfig();const db=await connectDb(config);
 let now=Date.parse('2026-12-19T12:00:00Z');
 try {
  await migrate(db,config);
  await fn(db,new SessionService(db,'DEMO',()=>new Date(now)),ms=>{now+=ms});
 }finally{await db.close()}
}

test('demo sessions store hashes only, use random tokens and recover only the intended actor',async()=>fixture(async(db,svc)=>{
 const issued=await svc.issue('alice');const other=await svc.issue('bob');
 assert.match(issued.sessionToken,/^[A-Za-z0-9_-]{43}$/);
 assert.match(issued.csrfToken,/^[A-Za-z0-9_-]{43}$/);
 assert.notEqual(issued.sessionToken,other.sessionToken);
 assert.notEqual(issued.csrfToken,other.csrfToken);
 const rows=await db.query('SELECT * FROM app_sessions WHERE actor_id=$1',['alice']);
 assert.equal(rows.length,1);const row=rows[0]!;
 assert.equal(row.session_hash,digest(issued.sessionToken));
 assert.equal(row.csrf_hash,digest(issued.csrfToken));
 assert.ok(!JSON.stringify(row).includes(issued.sessionToken));
 assert.ok(!JSON.stringify(row).includes(issued.csrfToken));
 assert.deepEqual(await svc.resolve(issued.sessionToken),{actor:'alice',csrfToken:issued.csrfToken,expiresAt:issued.expiresAt});
 assert.equal((await svc.resolve(other.sessionToken))?.actor,'bob');
 for(const invalid of [undefined,'','alice','x'.repeat(43),issued.sessionToken+'=',issued.csrfToken])assert.equal(await svc.resolve(invalid),null);
 assert.equal(issued.expiresAt,'2027-01-18T12:00:00.000Z');
}));

test('CSRF token must belong to a live session; cross-session and missing tokens rejected',async()=>fixture(async(_db,svc)=>{
 const a=await svc.issue('alice'),b=await svc.issue('bob');
 assert.equal((await svc.verifyCsrf(a.sessionToken,a.csrfToken)).actor,'alice');
 await assert.rejects(()=>svc.verifyCsrf(a.sessionToken,b.csrfToken),isApiError('CSRF_INVALID',403));
 await assert.rejects(()=>svc.verifyCsrf(a.sessionToken,undefined),isApiError('CSRF_INVALID',403));
 await assert.rejects(()=>svc.verifyCsrf(a.sessionToken,'bad'),isApiError('CSRF_INVALID',403));
 await assert.rejects(()=>svc.verifyCsrf(undefined,a.csrfToken),isApiError('AUTHENTICATION_REQUIRED',401));
}));

test('expiry is absolute, rotate revokes prior session, logout idempotent',async()=>fixture(async(_db,svc,advance)=>{
 const a=await svc.issue('alice');
 assert.ok(await svc.resolve(a.sessionToken));
 const b=await svc.issue('bob',a.sessionToken);
 assert.equal(await svc.resolve(a.sessionToken),null);
 assert.equal((await svc.resolve(b.sessionToken))?.actor,'bob');
 await svc.revoke(b.sessionToken);await svc.revoke(b.sessionToken);await svc.revoke(undefined);
 assert.equal(await svc.resolve(b.sessionToken),null);
 await assert.rejects(()=>svc.verifyCsrf(b.sessionToken,b.csrfToken),isApiError('AUTHENTICATION_REQUIRED',401));
 const c=await svc.issue('charlie');
 advance(SESSION_TTL_SECONDS*1000-1);
 assert.ok(await svc.resolve(c.sessionToken));
 advance(1);
 assert.equal(await svc.resolve(c.sessionToken),null);
}));

test('demo gate rejects arbitrary or verified identities and refuses to resolve demo sessions in production',async()=>fixture(async(db,svc)=>{
 const a=await svc.issue('alice');
 await assert.rejects(()=>svc.issue('nonexistent'),isApiError('INVALID_DEMO_ACCOUNT',401));
 // Seed IDs are never enough if they became real/verified users.
 await db.query("UPDATE users SET steam_id='76561198000000000',identity_verified=true WHERE id='alice'");
 await assert.rejects(()=>svc.issue('alice'),isApiError('INVALID_DEMO_ACCOUNT',401));
 assert.equal(await svc.resolve(a.sessionToken),null);
 const b=await svc.issue('bob');
 const disabled=new SessionService(db,'DISABLED');
 await assert.rejects(()=>disabled.issue('bob'),isApiError('DEMO_DISABLED',403));
 assert.equal(await disabled.resolve(b.sessionToken),null);
}));

test('verified Steam sessions are distinct from fixture sessions and require exact database identity',async()=>fixture(async(db,demo)=>{
 // Synthetic DB record only, in memory. This test never verifies a real Steam account.
 const id='steam-fixture-only',steamId64='76561198000000000';
 await db.query('INSERT INTO users (id,steam_id,display_name,identity_verified) VALUES ($1,$2,$3,true)',[id,steamId64,'Test fixture']);
 const proof={verification:'VERIFIED' as const,actor:id,steamId64};
 const steam=new SessionService(db,'STEAM',()=>new Date('2026-12-19T12:00:00Z'));
 await assert.rejects(()=>demo.issueSteam(proof),isApiError('STEAM_LOGIN_DISABLED',403));
 await assert.rejects(()=>steam.issue('alice'),isApiError('DEMO_DISABLED',403));
 await assert.rejects(()=>steam.issueSteam({...proof,actor:'alice'}),isApiError('INVALID_STEAM_ACCOUNT',401));
 await assert.rejects(()=>steam.issueSteam({...proof,steamId64:'76561198000000001'}),isApiError('INVALID_STEAM_ACCOUNT',401));
 const a=await demo.issue('alice'),real=await steam.issueSteam(proof);
 assert.equal((await steam.resolve(real.sessionToken))?.actor,id);
 assert.equal(await steam.resolve(a.sessionToken),null);
 assert.equal(await demo.resolve(real.sessionToken),null);
 assert.equal((await db.query('SELECT auth_mode FROM app_sessions WHERE actor_id=$1',[id]))[0]?.auth_mode,'STEAM');
 await demo.revoke(real.sessionToken);assert.ok(await steam.resolve(real.sessionToken));
 await steam.revoke(real.sessionToken);assert.equal(await steam.resolve(real.sessionToken),null);
}));
