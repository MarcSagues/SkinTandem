// S06-P: the trade history reads as sentences, translated, from each side.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ES} from '../app/es';
import {eventText,eventTone} from '../app/history-events';
const src=readFileSync(new URL('../app/history-events.ts',import.meta.url),'utf8');
const say=(kind:string,actor_id:string|null,who='alice')=>eventText({kind,actor_id,status:'AGREED'},who,id=>id);
test('every event sentence is translated',()=>{
 const texts=[...src.matchAll(/(?:by|all)\(('[^']+')(?:,('[^']+'))?\)/g)].flatMap(m=>[m[1],m[2]]).filter(Boolean).map(x=>x!.slice(1,-1));
 assert.ok(texts.length>25);assert.deepEqual(texts.filter(t=>!(t in ES)),[]);
});
test('says who did it; every event the API writes has a sentence',()=>{
 assert.equal(say('OFFER_SENT','alice'),'You sent the offer');assert.equal(say('OFFER_SENT','bob'),'bob sent the offer');
 assert.equal(say('EXCHANGE_COMPLETED',null),'Exchange completed');assert.equal(eventTone('EXCHANGE_COMPLETED'),'good');assert.equal(eventTone('DECLINED_WEB'),'bad');
 for(const k of ['OFFER_SENT','REVISION_SENT','AGREEMENT_REACHED','DECLINED_WEB','WITHDRAWN_WEB','OFFER_SUPERSEDED','STEAM_OFFER_REPORTED','EXCHANGE_CONFIRMED','EXCHANGE_COMPLETED','STEAM_ACCEPTED_BY_BOTH','CLOSURE_REQUESTED','CLOSURE_WITHDRAWN','CLOSED_UNVERIFIED_BY_BOTH','CLOSED_UNVERIFIED_AFTER_WAIT'])assert.match(src,new RegExp(' '+k+':'),k);
 assert.equal(say('SOMETHING_NEW',null),'Agreed','unknown events fall back to the trade status');
});
