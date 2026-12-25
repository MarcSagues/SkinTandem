import {test} from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import * as React from 'react';
(Module as unknown as {_extensions:Record<string,()=>void>})._extensions['.css']=()=>{};
(globalThis as {React?:typeof React}).React=React;

test('S10-M: the profile shows only facts that exist, never rows of dashes',async()=>{
 const {profileFacts}=await import('../app/components/Profile');
 const base={id:'b',display_name:'Bob',identity_verified:false,listed_count:2,listed_estimate_minor:231800,completed_trades:1,reversals_last_90_days:null,steam_account_age_days:null,member_since:null};
 assert.deepEqual(profileFacts(base).map(f=>[f.value,f.label]),[['2','skins listed'],['€2,318.00','listed value'],['1','completed trade']]);
 const full=profileFacts({...base,listed_count:0,reversals_last_90_days:1,steam_account_age_days:800,member_since:'2026-03-02T00:00:00Z'});
 assert.deepEqual(full.map(f=>f.value),['0','1','1','2 y','Mar 2026']);
 assert.equal(full[2]!.tone,'red');
 const {readFileSync}=await import('node:fs');
 const src=readFileSync(new URL('../app/components/Profile.tsx',import.meta.url),'utf8');
 assert.doesNotMatch(src,/TradingSetupPanel|Pro requests|Identity verification is independent/,'setup lives in Settings; no filler text');
 assert.match(readFileSync(new URL('../app/components/Settings.tsx',import.meta.url),'utf8'),/TradingSetupPanel/);
});

test('S10-P: the Steam profile link is shown only for a steamcommunity.com profile URL',async()=>{
 const {readFileSync}=await import('node:fs');
 const src=readFileSync(new URL('../app/components/Profile.tsx',import.meta.url),'utf8');
 assert.match(src,/steamcommunity\\\.com\\\/profiles\\\/7656119\\d\{10\}\$/);
 assert.match(src,/rel="noopener noreferrer"/);
});

test('S26-AB: the CSGO-Rep link exists only when the Steam profile is shown',async()=>{
 const {csgoRepUrl}=await import('../app/components/Profile');
 assert.equal(csgoRepUrl('https://steamcommunity.com/profiles/76561198000000001'),'https://csgo-rep.com/profile/76561198000000001');
 for(const x of [null,undefined,'','https://steamcommunity.com/id/name','https://evil.example/profiles/76561198000000001'])assert.equal(csgoRepUrl(x),null);
});
