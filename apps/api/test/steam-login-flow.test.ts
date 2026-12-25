import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SteamLoginFlow,type SteamEnrollmentPort } from '../src/steam-login-flow.ts';
import { ApiError } from '../src/errors.ts';
import type { VerifiedSteamAccount } from '../src/session.ts';

const challenge={state:'synthetic-state',browserBinding:'synthetic-browser-binding',redirectUrl:'https://steamcommunity.com/openid/',expiresAt:'2026-12-19T12:10:00.000Z'};
const callback={state:challenge.state,browserBinding:challenge.browserBinding,callbackUrl:'https://test.example/callback'};
const steamId64='76561198000000000';

test('synthetic enrollment can never create an authenticated application session',async()=>{
 const enrollment:SteamEnrollmentPort={begin:async()=>challenge,complete:async()=>({verification:'SIMULATED',steamId64})};
 let called=false;
 const flow=new SteamLoginFlow(enrollment,{issueSteam:async()=>{called=true;throw Error('must never be called')}});
 assert.deepEqual(await flow.begin(),challenge);
 await assert.rejects(()=>flow.complete(callback),e=>e instanceof ApiError&&e.code==='STEAM_IDENTITY_NOT_VERIFIED');
 assert.equal(called,false);
});

test('server-internal trusted completion passes only the confirmed account to session issuer',async()=>{
 // Isolated fixture testing dependency delegation, not a real Steam assertion or session.
 const result={verification:'VERIFIED' as const,actor:'fixture-verified',steamId64};
 let observed:VerifiedSteamAccount|undefined,prior:string|undefined;
 const enrollment:SteamEnrollmentPort={begin:async()=>challenge,complete:async input=>{assert.deepEqual(input,callback);return result}};
 const flow=new SteamLoginFlow(enrollment,{issueSteam:async(account,previous)=>{observed=account;prior=previous;return {actor:account.actor,sessionToken:'fixture-token',csrfToken:'fixture-csrf',expiresAt:challenge.expiresAt,remember:false}}});
 const session=await flow.complete(callback,'previous-fixture');
 assert.deepEqual(observed,result);assert.equal(prior,'previous-fixture');assert.equal(session.actor,result.actor);
});
