import {test} from 'node:test';
import assert from 'node:assert/strict';
import {feedMessage,priceNotice,priceCoverage,coverageNotice,needsPhase,type PricingStatus} from '../app/pricing-status';

const base:PricingStatus={provider:'csfloat',result:'OK',httpStatus:null,lastSuccessAt:'2026-12-20T10:00:00Z',fresh:true,refreshing:false,quoteCount:120};
const denied:PricingStatus={...base,result:'ACCESS_DENIED',httpStatus:403,fresh:false,quoteCount:null};
// Player-facing text (text + action) must never ask for or mention keys/credentials.
const playerText=(n:{text:string;action:string|null})=>n.text+' '+(n.action??'');
const NO_KEYS=/key|token|password|credential|secret/i;

test('do not tell a trader to configure CSFloat for an ECB denial',()=>{
 assert.match(feedMessage({...denied,failureStage:'ecb'}),/ECB.*HTTP 403/);
 assert.doesNotMatch(feedMessage({...denied,failureStage:'ecb'}),/key/i);
 assert.match(feedMessage({...denied,failureStage:'csfloat',keyMissing:true}),/no API key configured on the server/);
 assert.match(feedMessage({...denied,failureStage:'csfloat',keyMissing:false}),/permissions/);
 assert.match(feedMessage({...base,result:'RATE_LIMITED',httpStatus:429}),/limited.*HTTP 429/);
});

test('access denied: the player gets a clear "nothing to do" action; the stage and code go to the operator line only',()=>{
 for(const variant of [{failureStage:'ecb' as const},{failureStage:'csfloat' as const,keyMissing:true},{failureStage:'csfloat' as const,keyMissing:false},{failureStage:null}]){
  const n=priceNotice({...denied,...variant,retryAt:'2026-12-20T11:00:00Z'},()=>'20 Dec, 11:00');
  assert.equal(n.tone,'warn');
  assert.doesNotMatch(playerText(n),NO_KEYS,JSON.stringify(variant));
  assert.doesNotMatch(playerText(n),/HTTP|ECB|CSFloat/,'technical detail stays out of the player text');
  assert.match(n.action!,/Nothing to do on your side.*Listing and trading still work.*Next automatic check from 20 Dec, 11:00/);
  assert.match(n.operator!,/HTTP 403/);
 }
 assert.match(priceNotice({...denied,failureStage:'ecb'}).operator!,/ECB.*connectivity.*not involved/);
 assert.doesNotMatch(priceNotice({...denied,failureStage:'ecb'}).operator!,/API key/,'an ECB failure is never blamed on the CSFloat key');
 assert.match(priceNotice({...denied,failureStage:null}).operator!,/next check will identify the provider/);
});

test('ECB failure (unavailable): explained as a service outage with the automatic retry',()=>{
 const n=priceNotice({...base,result:'UNAVAILABLE',failureStage:'ecb',httpStatus:503,fresh:false,retryAt:'2026-12-20T11:00:00Z'},()=>'11:00');
 assert.equal(n.tone,'warn');
 assert.match(n.text,/unavailable/);
 assert.match(n.action!,/still work.*11:00/);
 assert.equal(n.operator,'ECB exchange rate · HTTP 503');
 assert.doesNotMatch(playerText(n),NO_KEYS);
});

test('rate limit: no action needed, when the next check happens, provider and code for the operator',()=>{
 const n=priceNotice({...base,result:'RATE_LIMITED',failureStage:'csfloat',httpStatus:429,retryAt:'2026-12-20T10:15:00Z'},()=>'10:15');
 assert.equal(n.tone,'info');
 assert.match(n.action!,/No action needed.*10:15/);
 assert.equal(n.operator,'CSFloat listings · HTTP 429');
 assert.match(priceNotice({...base,result:'RATE_LIMITED',retryAt:null}).action!,/next check is automatic/);
});

test('no feed, refreshing, empty, stale and healthy states',()=>{
 const none=priceNotice(null);
 assert.match(none.text,/not available yet/);
 assert.doesNotMatch(playerText(none),/worker/,'the worker is operator detail');
 assert.match(none.operator!,/pricing worker/);
 assert.deepEqual(priceNotice({...base,refreshing:true}),{tone:'info',text:'Updating price estimates…',action:null,operator:null});
 assert.match(priceNotice({...base,quoteCount:0}).text,/No current price quotes/);
 assert.match(priceNotice({...base,fresh:false}).text,/out of date/);
 const ok=priceNotice(base);
 assert.equal(ok.tone,'ok');
 assert.match(ok.text,/CSFloat.*3 lowest buy-now.*EUR.*exclude sticker and charm premiums/);
 assert.match(priceNotice({...base,provider:'skinport'}).text,/Skinport · listing medians/);
});

test('partial coverage: subtotal only from priced items; unknown Doppler phase gets its own action',()=>{
 const items=[
  {title:'AK-47 | Redline',phase:null,price_minor:4200},
  {title:'Karambit | Doppler',phase:'Phase 2',price_minor:121400},
  {title:'M9 Bayonet | Doppler',phase:null,price_minor:0,price_known:false},
  {title:'Butterfly Knife | Gamma Doppler',phase:null,price_minor:0,price_known:false},
  {title:'AWP | Asiimov',phase:null,price_minor:0,price_known:false},
  {title:'Kilowatt Case',phase:null,price_minor:3000,price_known:false}, // stale price behind price_known=false never counts
 ];
 const c=priceCoverage(items);
 assert.deepEqual(c,{total:6,priced:2,phaseUnknown:2,noQuote:2,subtotal:125600});
 const withLookup=coverageNotice(c,true)!;
 assert.match(withLookup.text,/^2 of 6 items have an estimate; totals include only those\. 2 Doppler items need their phase to be priced\. 2 have no current quote yet\.$/);
 assert.match(withLookup.action!,/Sync with Steam \+ phase lookup/);
 assert.match(coverageNotice(c,false)!.action!,/Steam does not supply the phase.*can still be listed and traded/);
 assert.doesNotMatch(playerText(withLookup),NO_KEYS);
 assert.equal(coverageNotice(priceCoverage([items[2]!]),true)!.text,'0 of 1 items have an estimate; totals include only those. 1 Doppler item needs its phase to be priced.');
});

test('full or empty coverage shows no partial notice; phase detection matches the price tag rule',()=>{
 assert.equal(coverageNotice(priceCoverage([]),true),null);
 assert.equal(coverageNotice(priceCoverage([{title:'AK-47 | Redline',price_minor:4200}]),true),null);
 assert.equal(needsPhase({title:'★ Karambit | Doppler',phase:null}),true);
 assert.equal(needsPhase({title:'Glock-18 | Gamma Doppler',phase:null}),true);
 assert.equal(needsPhase({title:'Karambit | Doppler',phase:'Ruby'}),false);
 assert.equal(needsPhase({title:'AK-47 | Redline',phase:null}),false);
});

test('S08-C: every missing price has a reason, and the CSFloat quota is visible to the operator',async()=>{
 const {priceCoverage,coverageNotice,missingPriceReason,quotaText,priceNotice}=await import('../app/pricing-status');
 const item=(title:string,price_state:string|null,price_minor=0,quote_listings:number|null=null)=>({title,price_state,price_minor,price_known:price_minor>0,quote_listings});
 const items=[item('AK-47 | A','priced',1000),item('Sticker | B','thin',0,2),item('AK-47 | C','error'),item('Sealed Graffiti | D','pending'),item('★ Karambit | Doppler','phase')];
 const c=priceCoverage(items);
 assert.deepEqual({...c,subtotal:undefined},{total:5,priced:1,phaseUnknown:1,noQuote:3,subtotal:undefined,thin:1,failed:1,pending:1});
 const n=coverageNotice(c,false)!;
 assert.match(n.text,/1 of 5 items have an estimate/);
 assert.match(n.text,/1 has fewer than 3 buy-now listings on CSFloat/);
 assert.match(n.text,/1 could not be quoted and will be retried within 30 minutes/);
 assert.match(n.text,/1 is waiting for a quote; every tradable item is quoted at least once a day/);
 assert.equal(missingPriceReason(items[0]!),null);
 assert.equal(missingPriceReason(items[1]!),'No estimate: only 2 buy-now listings on CSFloat (3 needed) and no Skinport price.');
 assert.equal(missingPriceReason(item('X','thin',0,1)),'No estimate: only 1 buy-now listing on CSFloat (3 needed) and no Skinport price.');
 assert.match(missingPriceReason(items[4]!)!,/phase is unknown/);
 // Older API responses without price_state keep the previous wording.
 assert.match(coverageNotice(priceCoverage([item('AK-47 | A',null,1000),item('AK-47 | C',null)]),false)!.text,/1 has no current quote yet/);
 const feed={provider:'csfloat' as const,result:'OK' as const,lastSuccessAt:'2026-12-20T22:00:00Z',fresh:true,refreshing:false,quoteCount:5,quota:{limit:2000,remaining:1234,resetAt:'2026-12-20T23:40:00Z'}};
 assert.equal(quotaText(feed,()=> '23:40'),'CSFloat quota: 1,234 of 2,000 left · resets 23:40');
 assert.equal(priceNotice(feed,()=> '23:40').operator,'CSFloat quota: 1,234 of 2,000 left · resets 23:40');
 assert.equal(quotaText({...feed,quota:null}),null);
 assert.match(priceNotice({...feed,result:'RATE_LIMITED',retryAt:'2026-12-20T23:40:00Z'},()=> '23:40').operator!,/CSFloat quota: 1,234 of 2,000 left/);
});

test('ADR-012: the Skinport fallback is announced to players and its state shown to the operator',async()=>{
 const {fallbackText}=await import('../app/pricing-status');
 const item=(title:string,price_state:string|null,price_minor=0,quote_listings:number|null=null)=>({title,price_state,price_minor,price_known:price_minor>0,quote_listings});
 const feed:PricingStatus={...base,fallback:{provider:'skinport',lastSuccessAt:'2026-12-21T10:20:00Z',quoteCount:24987,fresh:true}};
 const n=priceNotice(feed,()=> '10:20');
 assert.match(n.text,/Skinport listing median when CSFloat has too few listings/);
 assert.equal(n.operator,'Skinport fallback: 24,987 items · updated 10:20');
 assert.doesNotMatch(playerText(n),NO_KEYS);
 // A stale fallback is not promised to players; the operator sees why.
 const stale=priceNotice({...feed,fallback:{...feed.fallback!,fresh:false}},()=> '10:20');
 assert.doesNotMatch(stale.text,/Skinport/);
 assert.match(stale.operator!,/out of date, not used/);
 assert.equal(fallbackText({...feed,fallback:{provider:'skinport',lastSuccessAt:null,quoteCount:null,fresh:false}}),'Skinport fallback: not loaded yet');
 assert.equal(fallbackText(base),null);
 assert.match(coverageNotice(priceCoverage([item('AK-47 | A','thin',0,1)]),false)!.text,/no Skinport price/);
});
