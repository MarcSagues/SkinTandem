import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash,randomBytes } from 'node:crypto';
import { connectDb,migrate,type Database } from '../src/db.ts';
import { ApiError } from '../src/errors.ts';
import { SteamOnboardingService,STEAM_LOGIN_TTL_SECONDS,type SteamLoginChallenge } from '../src/steam-onboarding.ts';
import type { SteamOpenIdConfig,SteamAssertionVerifier } from '../../../packages/steam-adapter/src/openid.ts';
import { testConfig } from './db-target.ts';

const digest=(token:string)=>createHash('sha256').update(token,'utf8').digest('hex');
const isApiError=(code:string,status:number)=>(err:unknown)=>err instanceof ApiError&&err.code===code&&err.status===status;
const openId:SteamOpenIdConfig={realm:'https://example.test/',callbackUrl:'https://example.test/api/v1/auth/steam/callback'};
// Fictional SteamID-shaped values solely for isolated simulation tests.
// No account is contacted or created by the test provider.
const sampleId='76561198000000000';
const sampleTime=Date.parse('2026-12-19T12:00:00Z');
const sampleNonce='2026-12-19T12:00:00Zsimulated-a';
const simulated:SteamAssertionVerifier={verify:async input=>({verification:'SIMULATED',steamId64:input.steamId64})};
function callback(challenge:SteamLoginChallenge,nonce=sampleNonce,steamId=sampleId){
 const url=new URL(openId.callbackUrl);
 url.searchParams.set('state',challenge.state);
 const returnTo=url.href;
 for(const [key,value] of Object.entries({
  'openid.ns':'http://specs.openid.net/auth/2.0',
  'openid.mode':'id_res',
  'openid.op_endpoint':'https://steamcommunity.com/openid/login',
  'openid.claimed_id':'https://steamcommunity.com/openid/id/'+steamId,
  'openid.identity':'https://steamcommunity.com/openid/id/'+steamId,
  'openid.return_to':returnTo,
  'openid.response_nonce':nonce,
  'openid.assoc_handle':'simulated-association',
  'openid.signed':'op_endpoint,return_to,response_nonce,assoc_handle,claimed_id,identity',
  'openid.sig':'ZmFrZQ==',
 }))url.searchParams.set(key,value);
 return {state:challenge.state,browserBinding:challenge.browserBinding,callbackUrl:url.href};
}
async function fixture(fn:(db:Database,now:()=>Date,advance:(ms:number)=>void)=>Promise<void>,seed=true){
 const config=await testConfig({seed});
 const db=await connectDb(config);let now=sampleTime;
 try{await migrate(db,config);await fn(db,()=>new Date(now),ms=>{now+=ms})}finally{await db.close()}
}

test('Steam login challenge persists only independent hashes, has a fixed ten-minute expiry and a registered callback',async()=>fixture(async(db,now)=>{
 const svc=new SteamOnboardingService(db,{mode:'test',demo:true,openId},simulated,now);
 const a=await svc.begin(),b=await svc.begin();
 assert.match(a.state,/^[A-Za-z0-9_-]{43}$/);assert.match(a.browserBinding,/^[A-Za-z0-9_-]{43}$/);
 assert.notEqual(a.state,a.browserBinding);assert.notEqual(a.state,b.state);assert.notEqual(a.browserBinding,b.browserBinding);
 const [row]=await db.query('SELECT * FROM steam_login_challenges WHERE state_hash=$1',[digest(a.state)]);
 assert.ok(row);assert.equal(row.browser_hash,digest(a.browserBinding));assert.equal(row.callback_base,openId.callbackUrl);assert.equal(row.realm,openId.realm);
 assert.ok(!JSON.stringify(row).includes(a.state));assert.ok(!JSON.stringify(row).includes(a.browserBinding));
 assert.equal(a.expiresAt,'2026-12-19T12:10:00.000Z');
 const redirect=new URL(a.redirectUrl);
 assert.equal(redirect.origin,'https://steamcommunity.com');
 assert.equal(new URL(redirect.searchParams.get('openid.return_to')!).searchParams.get('state'),a.state);
 assert.ok(!a.redirectUrl.includes(a.browserBinding));
}));

test('wrong browser binding and expired challenges fail before invoking the provider',async()=>fixture(async(db,now,advance)=>{
 let calls=0;
 const provider:SteamAssertionVerifier={verify:async input=>{calls++;return {verification:'SIMULATED',steamId64:input.steamId64}}};
 const svc=new SteamOnboardingService(db,{mode:'test',demo:true,openId},provider,now);
 const a=await svc.begin(),b=await svc.begin();
 const input=callback(a);
 await assert.rejects(()=>svc.complete({...input,browserBinding:b.browserBinding}),isApiError('STEAM_CHALLENGE_INVALID',401));
 assert.equal(calls,0);
 advance(STEAM_LOGIN_TTL_SECONDS*1000);
 await assert.rejects(()=>svc.complete(input),isApiError('STEAM_CHALLENGE_INVALID',401));
 assert.equal(calls,0);
}));

test('synthetic completion consumes once and records nonce hash; no identity verification or account is created',async()=>fixture(async(db,now)=>{
 const svc=new SteamOnboardingService(db,{mode:'test',demo:true,openId},simulated,now);
 const a=await svc.begin(),input=callback(a);
 const before=await db.query('SELECT * FROM users ORDER BY id');
 const result=await svc.complete(input);
 assert.deepEqual(result,{verification:'SIMULATED',steamId64:sampleId});
 const [challenge]=await db.query('SELECT consumed_at FROM steam_login_challenges WHERE state_hash=$1',[digest(a.state)]);
 assert.ok(challenge?.consumed_at);
 const [nonce]=await db.query('SELECT * FROM steam_login_nonces WHERE challenge_hash=$1',[digest(a.state)]);
 assert.equal(nonce?.nonce_hash,digest('steam-openid-2.0\0'+sampleNonce));
 assert.ok(!JSON.stringify(nonce).includes(sampleNonce));
 assert.deepEqual(await db.query('SELECT * FROM users ORDER BY id'),before);
 await assert.rejects(()=>svc.complete(input),isApiError('STEAM_CHALLENGE_INVALID',401));
 const b=await svc.begin();
 await assert.rejects(()=>svc.complete(callback(b)),isApiError('STEAM_ASSERTION_REPLAY',401));
 assert.equal((await db.query('SELECT * FROM steam_login_nonces')).length,1);
}));

test('two simultaneous completions cannot both consume a challenge',async()=>fixture(async(db,now)=>{
 const svc=new SteamOnboardingService(db,{mode:'test',demo:true,openId},simulated,now);
 const a=await svc.begin();
 const results=await Promise.allSettled([svc.complete(callback(a)),svc.complete(callback(a))]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(results.filter(r=>r.status==='rejected').length,1);
 assert.equal((await db.query('SELECT * FROM steam_login_nonces')).length,1);
}));

test('disabled mode, approved mode against demo DB, and unavailable provider fail closed',async()=>fixture(async(db,now)=>{
 let calls=0;
 const unavailable:SteamAssertionVerifier={verify:async()=>{calls++;return {verification:'UNAVAILABLE'}}};
 const disabled=new SteamOnboardingService(db,{mode:'disabled',demo:true},unavailable,now);
 await assert.rejects(()=>disabled.begin(),isApiError('STEAM_ONBOARDING_DISABLED',503));
 const approved=new SteamOnboardingService(db,{mode:'approved',demo:false,openId},unavailable,now);
 await assert.rejects(()=>approved.begin(),isApiError('STEAM_ONBOARDING_DEMO_DB',403));
 assert.equal(calls,0);
 const svc=new SteamOnboardingService(db,{mode:'test',demo:true,openId},unavailable,now);
 const a=await svc.begin();
 await assert.rejects(()=>svc.complete(callback(a)),isApiError('STEAM_VERIFICATION_UNAVAILABLE',503));
 assert.equal((await db.query('SELECT * FROM steam_login_nonces')).length,0);
 assert.equal((await db.query('SELECT * FROM users WHERE identity_verified=true')).length,0);
}));

test('simulated evidence cannot provision a real account even in an empty non-demo enrollment configuration',async()=>fixture(async(db,now)=>{
 const svc=new SteamOnboardingService(db,{mode:'approved',demo:false,openId},simulated,now);
 const a=await svc.begin();
 await assert.rejects(()=>svc.complete(callback(a)),isApiError('STEAM_ASSERTION_UNVERIFIED',401));
 assert.equal((await db.query('SELECT * FROM users')).length,0);
 assert.equal((await db.query('SELECT * FROM steam_login_nonces')).length,0);
},false));

test('real internal coordinator cannot turn simulated onboarding into a session',async()=>fixture(async(db,now)=>{
 const svc=new SteamOnboardingService(db,{mode:'test',demo:true,openId},simulated,now);
 const {SteamLoginFlow}=await import('../src/steam-login-flow.ts');
 const {SessionService}=await import('../src/session.ts');
 const flow=new SteamLoginFlow(svc,new SessionService(db,'STEAM',now));
 const a=await flow.begin();
 await assert.rejects(()=>flow.complete(callback(a)),isApiError('STEAM_IDENTITY_NOT_VERIFIED',403));
 assert.equal((await db.query('SELECT * FROM app_sessions')).length,0);
 assert.equal((await db.query('SELECT * FROM users WHERE identity_verified=true')).length,0);
}));
