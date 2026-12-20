// S08-B: one bad CSFloat variant must not block the others; 401/403/429 stop the batch and keep the global pause.
// Synthetic users and Steam responses only; CSFloat and the ECB are fakes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate, type Database } from '../src/db.ts';
import { InventorySyncService } from '../src/inventory-sync.ts';
import { CSFloatRefresh } from '../src/pricing/csfloat.ts';
import { SteamInventoryClient } from '../../../packages/steam-adapter/src/inventory.ts';
import { FeedError, type Target } from '../../../packages/pricing/src/csfloat.ts';

const ACTOR = 'fixture-owner', STEAM_ID = '76561198000000001';
const rate = async () => ({ date: '2026-12-18', rate: 1.2 });
const priced = { usd: 1200, eur: 1000 };

/** One Steam item per market name, all tradable rifles in Field-Tested. */
function inventory(names: string[]) {
  return JSON.stringify({
    success: 1, total_inventory_count: names.length,
    assets: names.map((_, i) => ({ appid: 730, contextid: '2', assetid: String(1001 + i), classid: String(1 + i), instanceid: '0', amount: '1' })),
    descriptions: names.map((name, i) => ({ appid: 730, classid: String(1 + i), instanceid: '0', tradable: 1, market_hash_name: name + ' (Field-Tested)',
      tags: [{ category: 'Type', internal_name: 'CSGO_Type_Rifle' }, { category: 'Exterior', internal_name: 'WearCategory2' }] })),
  });
}
async function fixture(names: string[], fn: (db: Database) => Promise<void>) {
  const config = { demo: true, seed: false, dataDir: 'memory://' };
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    await db.query('INSERT INTO users(id,steam_id,display_name,identity_verified) VALUES($1,$2,$3,true)', [ACTOR, STEAM_ID, 'Synthetic owner']);
    await db.query("INSERT INTO steam_trading_setup(user_id,partner_account_id,token_ciphertext,key_version,bound_steam_id) VALUES($1,'39734273','YQ==.YQ==.YQ==',1,$2)", [ACTOR, STEAM_ID]);
    const sync = new InventorySyncService(db, new SteamInventoryClient(async () => ({ status: 200, headers: { get: () => null }, text: async () => inventory(names) })), { cooldownSeconds: 0, rateLimitedCooldownSeconds: 0 });
    assert.equal((await sync.sync(ACTOR)).result, 'OK');
    await fn(db);
  } finally { await db.close(); }
}
const short = (t: Target) => t.name.replace(' (Field-Tested)', '');
const quotes = async (db: Database) => Object.fromEntries((await db.query<{ market_hash_name: string; price_minor: number | null }>(
  'SELECT market_hash_name,price_minor FROM csfloat_quotes ORDER BY 1')).map(r => [r.market_hash_name.replace(' (Field-Tested)', ''), r.price_minor]));
const state = async (db: Database) => (await db.query<{ last_result: string; failure_stage: string | null; failure_http: number | null; pause_s: number; success: boolean }>(
  "SELECT last_result,failure_stage,failure_http,round(extract(epoch FROM next_attempt_at-now()))::int AS pause_s,last_success_at IS NOT NULL AS success FROM pricing_refresh WHERE provider='csfloat'"))[0]!;
const allowNextRun = (db: Database) => db.exec("UPDATE pricing_refresh SET next_attempt_at=now()");

for (const [label, error] of [
  ['404 for that variant', new FeedError('UNAVAILABLE', 120, 404)],
  ['malformed listing body', new Error('Invalid listings')],
  ['oversized response', new Error('Response too large')],
] as const) {
  test(`three variants, the first fails (${label}): the other two get a quote and the failed one rotates back`, () => fixture(['AK-47 | A', 'AK-47 | B', 'AK-47 | C', 'AK-47 | D'], async db => {
    const calls: string[] = [];
    let first = true;
    const service = new CSFloatRefresh(db, { rate, quote: async t => { calls.push(short(t)); if (short(t) === 'AK-47 | A' && first) { first = false; throw error; } return priced; } });
    // Batch of 10 holds all four; A fails first, B, C and D are still quoted.
    assert.equal(await service.refresh(), 'OK');
    assert.deepEqual(calls, ['AK-47 | A', 'AK-47 | B', 'AK-47 | C', 'AK-47 | D']);
    assert.deepEqual(await quotes(db), { 'AK-47 | A': null, 'AK-47 | B': 1000, 'AK-47 | C': 1000, 'AK-47 | D': 1000 }, 'the failed variant shows no price, never a stale one');
    assert.deepEqual(Object.values(await state(db)).slice(0, 3), ['OK', null, null]);
    const prices = await db.query<{ title: string; price_minor: number }>('SELECT title,price_minor FROM valued_inventory_items WHERE owner_id=$1 ORDER BY title', [ACTOR]);
    assert.deepEqual(prices.map(p => p.price_minor), [0, 1000, 1000, 1000]);
    // Next run: everything is fresh, nobody is re-requested (A is not stuck at the head of the queue).
    await allowNextRun(db); calls.length = 0;
    assert.equal(await service.refresh(), 'OK');
    assert.deepEqual(calls, []);
    // S08-C: a variant whose last answer was an error is retried after 30 minutes (priced ones wait 6 hours).
    await db.exec("UPDATE csfloat_quotes SET observed_at=now()-interval '31 minutes'"); await allowNextRun(db);
    assert.equal(await service.refresh(), 'OK');
    assert.equal((await quotes(db))['AK-47 | A'], 1000);
  }));
}

test('a failing variant cannot hold the queue: the next run reaches variants beyond the first batch', () =>
  fixture(Array.from({ length: 12 }, (_, i) => 'AK-47 | ' + String.fromCharCode(65 + i)), async db => {
    const calls: string[] = [];
    const service = new CSFloatRefresh(db, { rate, quote: async t => { calls.push(short(t)); if (short(t) === 'AK-47 | A') throw new FeedError('UNAVAILABLE', 120, 500); return priced; } });
    assert.equal(await service.refresh(), 'OK');
    assert.equal(calls.length, 10);
    await allowNextRun(db); calls.length = 0;
    assert.equal(await service.refresh(), 'OK');
    assert.deepEqual(calls, ['AK-47 | K', 'AK-47 | L'], 'before S08-B the batch aborted at A every time and K, L were never quoted');
  }));

for (const status of [401, 403, 429] as const) {
  test(`HTTP ${status} on the second variant stops the batch, keeps the first quote and respects the global pause`, () => fixture(['AK-47 | A', 'AK-47 | B', 'AK-47 | C'], async db => {
    const calls: string[] = [];
    const error = status === 429 ? new FeedError('RATE_LIMITED', 900, 429) : new FeedError('ACCESS_DENIED', 1800, status);
    const service = new CSFloatRefresh(db, { rate, quote: async t => { calls.push(short(t)); if (short(t) === 'AK-47 | B') throw error; return priced; } });
    assert.equal(await service.refresh(), status === 429 ? 'RATE_LIMITED' : 'ACCESS_DENIED');
    assert.deepEqual(calls, ['AK-47 | A', 'AK-47 | B'], 'C is not requested after a stop');
    assert.deepEqual(await quotes(db), { 'AK-47 | A': 1000 }, 'B is not marked as a bad variant: the problem is the account or the provider');
    const s = await state(db);
    assert.deepEqual([s.last_result, s.failure_stage, s.failure_http, s.success], [status === 429 ? 'RATE_LIMITED' : 'ACCESS_DENIED', 'csfloat', status, true]);
    assert.ok(s.pause_s >= (status === 429 ? 890 : 1790), `global pause kept (${s.pause_s}s)`);
    calls.length = 0;
    assert.equal(await service.refresh(), 'COOLDOWN');
    assert.deepEqual(calls, [], 'nothing is requested during the pause');
  }));
}

test('every variant failing on its own reports UNAVAILABLE without blocking the next run', () => fixture(['AK-47 | A', 'AK-47 | B', 'AK-47 | C'], async db => {
  const calls: string[] = [];
  const service = new CSFloatRefresh(db, { rate, quote: async t => { calls.push(short(t)); throw new FeedError('UNAVAILABLE', 120, 404); } });
  assert.equal(await service.refresh(), 'UNAVAILABLE');
  assert.equal(calls.length, 3, 'all three were tried');
  const s = await state(db);
  assert.deepEqual([s.last_result, s.failure_stage, s.failure_http, s.success], ['UNAVAILABLE', 'csfloat', 404, false]);
  assert.ok(s.pause_s >= 110 && s.pause_s <= 130, `short pause (${s.pause_s}s)`);
  assert.deepEqual(await quotes(db), { 'AK-47 | A': null, 'AK-47 | B': null, 'AK-47 | C': null });
}));

test('invalid variants never fill the batch: valid ones behind ten invalid Dopplers still get quoted', () =>
  fixture([...Array.from({ length: 10 }, (_, i) => `A0${i} Knife | Doppler`), 'AK-47 | B', 'AK-47 | C'], async db => {
    // Ten Doppler items whose finish index does not match their phase: validTarget rejects them, so they are never
    // quoted or written and they sort first. Before S08-B they took the whole LIMIT 10 and nothing was priced.
    await db.exec("UPDATE inventory_items SET phase='Phase 1',paint_index=9999 WHERE steam_market_hash_name LIKE 'A0%'");
    const calls: string[] = [];
    const service = new CSFloatRefresh(db, { rate, quote: async t => { calls.push(short(t)); return priced; } });
    assert.equal(await service.refresh(), 'OK');
    assert.deepEqual(calls, ['AK-47 | B', 'AK-47 | C']);
  }));

test('an ECB failure still stops before any CSFloat request', () => fixture(['AK-47 | A', 'AK-47 | B'], async db => {
  const calls: string[] = [];
  const service = new CSFloatRefresh(db, { rate: async () => { throw new FeedError('UNAVAILABLE', 120, 503); }, quote: async t => { calls.push(short(t)); return priced; } });
  assert.equal(await service.refresh(), 'UNAVAILABLE');
  assert.deepEqual(calls, []);
  const s = await state(db);
  assert.deepEqual([s.failure_stage, s.failure_http], ['ecb', 503]);
}));
