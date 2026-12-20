import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { MAX_PRICE_BATCH, MAX_PRICE_MINOR, MAX_QUOTE_AGE_MS, MAX_QUOTE_FUTURE_MS, UnavailablePriceProvider,
  priceKeyId, quoteBatch, type PriceKey, type PriceProvider, type PriceQuote, type PriceUnavailableReason } from '../src/index.ts';

const now = new Date('2026-12-19T13:00:00.000Z');
const phase1: PriceKey = {catalogKey:'m9-bayonet-doppler',wear:'FN',phase:'Phase 1'};
const phase2: PriceKey = {...phase1,phase:'Phase 2'};
const noPhase: PriceKey = {catalogKey:'ak47-vulcan',wear:'FT',phase:null};
const quote = (key:PriceKey, patch:Partial<PriceQuote> = {}):PriceQuote => ({
  key, priceMinor:120_000, currency:'EUR', source:'Fixture prices', observedAt:now.toISOString(), verification:'SIMULATED', ...patch
});
const provider = (...quotes: unknown[]): PriceProvider => ({ quotes: async () => quotes as PriceQuote[] });
const unavailable = (key:PriceKey, reason:PriceUnavailableReason) => ({status:'UNAVAILABLE', key, reason});

test('safe default explicitly reports unavailable, never a fabricated or zero estimate', async () => {
  const result = await quoteBatch(new UnavailablePriceProvider(),[phase1,noPhase],'AUTHORIZED_SOURCE',now);
  assert.deepEqual(result,[unavailable(phase1,'NOT_AUTHORIZED'),unavailable(noPhase,'NOT_AUTHORIZED')]);
});
test('matches exact catalog, wear and phase; preserves order and deduplicates outbound requests', async () => {
  const results = await quoteBatch({quotes:async keys=>{
    assert.deepEqual(keys,[phase2,noPhase,phase1]);
    assert.ok(Object.isFrozen(keys)); assert.ok(keys.every(Object.isFrozen));
    return [quote(phase1),quote(phase2,{priceMinor:130_000}),quote(noPhase,{priceMinor:18_650})];
  }},[phase2,noPhase,phase1,phase2],'SIMULATED',now);
  assert.deepEqual(results.map(x=>x.status==='AVAILABLE'?x.quote.priceMinor:null),[130_000,18_650,120_000,130_000]);
  assert.notEqual(priceKeyId(phase1),priceKeyId(phase2));
  assert.notEqual(priceKeyId(noPhase),priceKeyId({...noPhase,wear:'MW'}));
});
test('missing exact variant is unknown, with no price fallback or phase normalization', async () => {
  const result=await quoteBatch(provider(quote(phase1)),[phase1,phase2],'SIMULATED',now);
  assert.equal(result[0]?.status,'AVAILABLE');
  assert.deepEqual(result[1],unavailable(phase2,'MISSING_QUOTE'));
  assert.deepEqual(await quoteBatch(provider(quote({...phase1,phase:null})),[phase1],'SIMULATED',now),[unavailable(phase1,'INVALID_QUOTE')]);
});
test('duplicate supplier quotes invalidate the affected variant only',async()=>{
  const result=await quoteBatch(provider(quote(phase1),quote(phase2),quote(phase1,{priceMinor:1})),[phase1,phase2],'SIMULATED',now);
  assert.deepEqual(result[0],unavailable(phase1,'DUPLICATE_QUOTE'));
  assert.equal(result[1]?.status,'AVAILABLE');
});
test('rejects invalid cents, non-EUR currency, unsafe source and invalid/non-UTC timestamps',async()=>{
  const fields: Record<string,unknown>[]=[{priceMinor:0},{priceMinor:-1},{priceMinor:1.5},{priceMinor:MAX_PRICE_MINOR+1},
    {priceMinor:NaN},{priceMinor:Infinity},{priceMinor:'120000'},{currency:'USD'},{source:'https://example.test'},
    {source:'<img src=x>'},{source:'secret\nlabel'},{source:''},{observedAt:'2026-02-30T12:00:00Z'},{observedAt:'2026-12-19T13:00:00+01:00'},
    {observedAt:'2026-12-19'},{verification:'UNVERIFIED'}];
  for(const field of fields){
    const result=await quoteBatch(provider({...quote(phase1),...field}),[phase1],'SIMULATED',now);
    assert.deepEqual(result,[unavailable(phase1,'INVALID_QUOTE')],JSON.stringify(field));
  }
});
test('freshness windows reject stale/future estimates and accept boundary times',async()=>{
  for(const [delta,expected] of [[-MAX_QUOTE_AGE_MS-1,'STALE_QUOTE'],[MAX_QUOTE_FUTURE_MS+1,'FUTURE_QUOTE']] as const){
    assert.deepEqual(await quoteBatch(provider(quote(phase1,{observedAt:new Date(now.getTime()+delta).toISOString()})),[phase1],'SIMULATED',now),[unavailable(phase1,expected)]);
  }
  for(const delta of [-MAX_QUOTE_AGE_MS,MAX_QUOTE_FUTURE_MS]){
    const result=await quoteBatch(provider(quote(phase1,{observedAt:new Date(now.getTime()+delta).toISOString(),priceMinor:MAX_PRICE_MINOR})),[phase1],'SIMULATED',now);
    assert.equal(result[0]?.status,'AVAILABLE');
  }
});
test('never elevates simulated quotes to authorized source or accepts the wrong mode',async()=>{
  assert.deepEqual(await quoteBatch(provider(quote(phase1)),[phase1],'AUTHORIZED_SOURCE',now),[unavailable(phase1,'MODE_MISMATCH')]);
  assert.deepEqual(await quoteBatch(provider(quote(phase1,{verification:'AUTHORIZED_SOURCE'})),[phase1],'SIMULATED',now),[unavailable(phase1,'MODE_MISMATCH')]);
  // A synthetic contract test for the mode boundary, not a live verified price.
  assert.equal((await quoteBatch(provider(quote(phase1,{verification:'AUTHORIZED_SOURCE'})),[phase1],'AUTHORIZED_SOURCE',now))[0]?.status,'AVAILABLE');
});
test('provider outages preserve explicit reasons and never leak error text',async()=>{
  assert.deepEqual(await quoteBatch({quotes:async()=>({status:'UNAVAILABLE',reason:'RATE_LIMITED'})},[phase1],'SIMULATED',now),[unavailable(phase1,'RATE_LIMITED')]);
  assert.deepEqual(await quoteBatch({quotes:async()=>{throw new Error('confidential adapter details')}},[phase1],'SIMULATED',now),[unavailable(phase1,'PROVIDER_UNAVAILABLE')]);
});
test('malformed, extraneous or oversized supplier response fails the batch closed',async()=>{
  for(const bad of [provider(quote(phase1),{key:{...phase2,phase:'unexpected'}}),provider(quote(phase1),quote(noPhase)),provider(...Array(MAX_PRICE_BATCH+1).fill(quote(phase1))),provider(null)]){
    assert.deepEqual(await quoteBatch(bad,[phase1,phase2],'SIMULATED',now),[unavailable(phase1,'INVALID_QUOTE'),unavailable(phase2,'INVALID_QUOTE')]);
  }
});
test('invalid or oversized requested batches never invoke the provider; empty batch is a no-op',async()=>{
  let calls=0;
  const fake:PriceProvider={quotes:async()=>{calls++;return []}};
  await assert.rejects(quoteBatch(fake,[{...phase1,wear:'Faux'}],'SIMULATED',now),RangeError);
  await assert.rejects(quoteBatch(fake,[{...phase1,phase:'unknown'}],'SIMULATED',now),RangeError);
  await assert.rejects(quoteBatch(fake,[{...phase1,catalogKey:'bad key'}],'SIMULATED',now),RangeError);
  await assert.rejects(quoteBatch(fake,Array(MAX_PRICE_BATCH+1).fill(phase1),'SIMULATED',now),RangeError);
  assert.deepEqual(await quoteBatch(fake,[],'SIMULATED',now),[]);
  assert.equal(calls,0);
});
