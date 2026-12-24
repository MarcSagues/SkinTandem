import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Database, SQL } from './db.ts';
import { fail } from './errors.ts';
import {
 buildSteamOpenIdRedirect,verifySteamOpenIdCallback,
 type SteamOpenIdConfig,type SteamAssertionVerifier,
} from '../../../packages/steam-adapter/src/openid.ts';
import { isSteamUint64 } from '../../../packages/steam-adapter/src/index.ts';

/** Internal enrollment boundary. It is not a public controller or login
 * session issuer. Even approved-mode wiring is subject to ADR-001 review. */
export type SteamOnboardingConfig=
 | {mode:'disabled';demo:boolean}
 | {mode:'test';demo:true;openId:SteamOpenIdConfig}
 | {mode:'approved';demo:false;openId:SteamOpenIdConfig};
export type SteamOnboardingResult=
 | {verification:'SIMULATED';steamId64:string}
 | {verification:'VERIFIED';actor:string;steamId64:string;remember?:true};
export type SteamLoginChallenge={state:string;browserBinding:string;redirectUrl:string;expiresAt:string};
export type SteamLoginCallback={state:string;browserBinding:string;callbackUrl:string};
export const STEAM_LOGIN_TTL_SECONDS=600;
const FIXTURE_ACTORS=['alice','bob','charlie'] as const;
const PUBLIC_INDIVIDUAL_ID_BASE=76_561_197_960_265_728n;
const PUBLIC_INDIVIDUAL_ID_MAX=PUBLIC_INDIVIDUAL_ID_BASE+4_294_967_295n;
const hash=(value:string)=>createHash('sha256').update(value,'utf8').digest('hex');
function isCanonicalSecret(value:unknown):value is string {
 return typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value)&&Buffer.from(value,'base64url').toString('base64url')===value;
}
function isPublicIndividualSteamId64(value:unknown):value is string {
 return isSteamUint64(value)&&BigInt(value)>PUBLIC_INDIVIDUAL_ID_BASE&&BigInt(value)<=PUBLIC_INDIVIDUAL_ID_MAX;
}
function callbackReturnTo(callbackBase:string,state:string){
 const url=new URL(callbackBase);url.searchParams.set('state',state);return url.href;
}
async function assertNoFixtureUsers(q:SQL){
 // Production onboarding must never run in a database containing synthetic
 // marketplace actors, even if a caller accidentally selects approved mode.
 const fixtures=await q.query('SELECT id FROM users WHERE id IN ($1,$2,$3) LIMIT 1',[...FIXTURE_ACTORS]);
 if(fixtures.length)fail(403,'STEAM_ONBOARDING_DEMO_DB','Real Steam onboarding is unavailable in a demo database');
}

export class SteamOnboardingService {
 private readonly config:SteamOnboardingConfig;
 constructor(private readonly db:Database,config:SteamOnboardingConfig,
  private readonly verifier:SteamAssertionVerifier,private readonly clock:()=>Date=()=>new Date()){
  // Copy immutable registered URLs; never obtain them from request headers.
  this.config=config.mode==='disabled'?{...config}:{...config,openId:{...config.openId}};
 }
 private enabled():Exclude<SteamOnboardingConfig,{mode:'disabled'}>{
  const config=this.config;
  if(config.mode==='disabled')fail(503,'STEAM_ONBOARDING_DISABLED','Steam onboarding is not available');
  // Defensive runtime check even when values were loaded outside TypeScript.
  if((config.mode==='approved'&&config.demo!==false)||(config.mode==='test'&&config.demo!==true))
   fail(403,'STEAM_ONBOARDING_MODE_INVALID','Steam onboarding mode is not available');
  return config;
 }
 async begin(source?:string,remember=false):Promise<SteamLoginChallenge>{
  const config=this.enabled();
  const state=randomBytes(32).toString('base64url');
  const browserBinding=randomBytes(32).toString('base64url');
  const now=this.clock().toISOString();
  const expiresAt=new Date(Date.parse(now)+STEAM_LOGIN_TTL_SECONDS*1000).toISOString();
  let redirectUrl:string;
  try {redirectUrl=buildSteamOpenIdRedirect(config.openId,state)}
  catch {fail(503,'STEAM_ONBOARDING_CONFIG_INVALID','Steam onboarding is not available')}
  await this.db.transaction(async q=>{
   if(config.mode==='approved')await assertNoFixtureUsers(q);
   // Retention: nonce hashes only matter inside the 5-minute replay window; keep a day, then drop them
   // together with their spent or expired challenges.
   await q.query(`DELETE FROM steam_login_nonces WHERE accepted_at<$1::timestamptz-interval '1 day'`,[now]);
   await q.query(`DELETE FROM steam_login_challenges c WHERE c.expires_at<$1::timestamptz-interval '1 day' AND NOT EXISTS(SELECT 1 FROM steam_login_nonces n WHERE n.challenge_hash=c.state_hash)`,[now]);
   await q.query(`INSERT INTO steam_login_challenges(state_hash,browser_hash,realm,callback_base,mode,created_at,expires_at,source,remember)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[hash(state),hash(browserBinding),config.openId.realm,config.openId.callbackUrl,config.mode,now,expiresAt,source??null,remember]);
  });
  // A future controller must put browserBinding into a separate secure
  // HttpOnly SameSite=Lax callback-compatible cookie, never a URL or JS storage.
  // state is intentionally sent to Steam via the signed registered return_to.
  return {state,browserBinding,redirectUrl,expiresAt};
 }
 async complete(input:SteamLoginCallback):Promise<SteamOnboardingResult>{
  const config=this.enabled();
  if(!isCanonicalSecret(input.state)||!isCanonicalSecret(input.browserBinding)||typeof input.callbackUrl!=='string')
   fail(401,'STEAM_CHALLENGE_INVALID','Steam login challenge is invalid or expired');
  const stateHash=hash(input.state),browserHash=hash(input.browserBinding);
  const challengeParams=[stateHash,browserHash,config.openId.realm,config.openId.callbackUrl,config.mode] as const;
  const now=this.clock().toISOString();
  const matches=await this.db.query(`SELECT state_hash FROM steam_login_challenges
    WHERE state_hash=$1 AND browser_hash=$2 AND realm=$3 AND callback_base=$4 AND mode=$5
    AND consumed_at IS NULL AND expires_at>$6 AND created_at<=$6`,[...challengeParams,now]);
  if(matches.length!==1)fail(401,'STEAM_CHALLENGE_INVALID','Steam login challenge is invalid or expired');
  if(config.mode==='approved')await assertNoFixtureUsers(this.db);
  // Perform provider verification only after validating the browser binding.
  // There is no API which can pass a claimed SteamID or self-attested evidence.
  let evidence:Awaited<ReturnType<typeof verifySteamOpenIdCallback>>;
  try{evidence=await verifySteamOpenIdCallback(config.openId,input.state,input.callbackUrl,this.verifier,new Date(now))}
  catch{fail(401,'STEAM_ASSERTION_INVALID','Steam login assertion is invalid')}
  if(evidence.verification==='UNAVAILABLE')fail(503,'STEAM_VERIFICATION_UNAVAILABLE','Steam identity verification is not available');
  if(evidence.verification==='REJECTED')fail(401,'STEAM_ASSERTION_INVALID','Steam login assertion is invalid');
  if(config.mode==='approved'&&evidence.verification!=='VERIFIED')fail(401,'STEAM_ASSERTION_UNVERIFIED','Steam login assertion is not verified');
  if(config.mode==='test'&&evidence.verification!=='SIMULATED')fail(403,'STEAM_TEST_EVIDENCE_REQUIRED','Only synthetic Steam assertions are allowed here');
  // Redundant invariants at the persistence boundary; a provider's result
  // cannot substitute a different identity or callback for the challenge.
  if(!isPublicIndividualSteamId64(evidence.steamId64)||evidence.returnTo!==callbackReturnTo(config.openId.callbackUrl,input.state)
    ||typeof evidence.responseNonce!=='string'||evidence.responseNonce.length===0||evidence.responseNonce.length>255)
   fail(401,'STEAM_ASSERTION_INVALID','Steam login assertion is invalid');
  const nonceHash=hash('steam-openid-2.0\0'+evidence.responseNonce);
  const acceptedAt=this.clock().toISOString();
  return this.db.transaction<SteamOnboardingResult>(async q=>{
   if(config.mode==='approved')await assertNoFixtureUsers(q);
   const consumed=await q.query<{state_hash:string;remember:boolean}>(`UPDATE steam_login_challenges SET consumed_at=$6
     WHERE state_hash=$1 AND browser_hash=$2 AND realm=$3 AND callback_base=$4 AND mode=$5
     AND consumed_at IS NULL AND expires_at>$6 AND created_at<=$6 RETURNING state_hash,remember`,[...challengeParams,acceptedAt]);
   if(consumed.length!==1)fail(401,'STEAM_CHALLENGE_INVALID','Steam login challenge is invalid or expired');
   const accepted=await q.query(`INSERT INTO steam_login_nonces(nonce_hash,challenge_hash,accepted_at)
     VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING nonce_hash`,[nonceHash,stateHash,acceptedAt]);
   if(accepted.length!==1)fail(401,'STEAM_ASSERTION_REPLAY','Steam login assertion has already been accepted');
   const remember=consumed[0]!.remember?{remember:true as const}:{};
   if(evidence.verification==='SIMULATED'){
    // Test path exercises exactly the state/nonce transaction above, but can
    // never claim verification, provision an account, or issue a session.
    return {verification:'SIMULATED',steamId64:evidence.steamId64};
   }
   // The approved+verified branch is intentionally not exposed by the app.
   // No display name is supplied by the browser or treated as proof; only
   // the provider-verified SteamID is stored. Future profile sync is separate.
   const [created]=await q.query<{id:string}>(`INSERT INTO users(id,steam_id,display_name,identity_verified,arrived_from)
      VALUES($1,$2,$3,true,(SELECT source FROM steam_login_challenges WHERE state_hash=$4)) ON CONFLICT(steam_id) DO NOTHING RETURNING id`,[randomUUID(),evidence.steamId64,`Steam user ${evidence.steamId64.slice(-4)}`,stateHash]);
   if(created)return {verification:'VERIFIED',actor:created.id,steamId64:evidence.steamId64,...remember};
   const [existing]=await q.query<{id:string;identity_verified:boolean}>(`SELECT id,identity_verified FROM users
      WHERE steam_id=$1 FOR UPDATE`,[evidence.steamId64]);
   // Never silently upgrade/link an earlier unverified claim or a demo actor.
   if(!existing||!existing.identity_verified||FIXTURE_ACTORS.some(id=>id===existing.id))
    fail(409,'STEAM_ACCOUNT_CONFLICT','Steam account requires manual review');
   return {verification:'VERIFIED',actor:existing.id,steamId64:evidence.steamId64,...remember};
  });
 }
}
