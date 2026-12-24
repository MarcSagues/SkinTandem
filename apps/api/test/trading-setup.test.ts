import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from '../src/app.ts';
import { connectDb, migrate } from '../src/db.ts';
import { MarketplaceService } from '../src/service.ts';
import { TradingSetupService, TradeTokenCipher, seedDemoTradingSetup } from '../src/trading-setup.ts';
import { ApiError } from '../src/errors.ts';
import type { LogEntry } from '../src/observability.ts';
import { testConfig } from './db-target.ts';

const origin = 'http://127.0.0.1:3000';
const VALID = 'https://steamcommunity.com/tradeoffer/new/?partner=123456789&token=SecretTok-42';
function client(url: string) {
  const sessions = new Map<string, Promise<{ cookie: string; csrfToken: string }>>();
  const login = async (actor: string) => {
    const r = await fetch(url + '/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ actor }) });
    const d = await r.json() as { csrfToken: string };
    return { cookie: r.headers.get('set-cookie')!.split(';')[0]!, csrfToken: d.csrfToken };
  };
  return async (path: string, actor?: string, method = 'GET', body?: unknown) => {
    const headers: Record<string, string> = { 'content-type': 'application/json', origin };
    if (actor) { if (!sessions.has(actor)) sessions.set(actor, login(actor)); const s = await sessions.get(actor)!; headers.cookie = s.cookie; headers['x-csrf-token'] = s.csrfToken; }
    const res = await fetch(url + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, data: JSON.parse(text) as any, text };
  };
}

test('Trade URL is required on both sides to list, request or trade; strict validation; the token never comes back', async () => {
  const logs: LogEntry[] = [];
  const { app, close } = await makeApp(await testConfig({ log: e => logs.push(e) }));
  try {
    await app.listen(0, '127.0.0.1');
    const req = client(await app.getUrl() + '/api/v1');
    const status = await req('/me/trading-setup', 'alice');
    assert.equal(status.data.tradeUrl.configured, true, 'demo traders are seeded');
    assert.equal(status.data.tradeUrl.boundToVerifiedSteam, false);
    assert.equal(status.data.inventory.visibility, 'UNKNOWN');
    assert.doesNotMatch(status.text, /DemoAliceTok/, 'token never returned');
    assert.match(status.data.tradeUrl.maskedUrl, /token=••••ok$/);
    assert.deepEqual((await req('/me', 'alice')).data.trade_setup, { configured: true, bound_to_verified_steam: false });

    assert.equal((await req('/me/trading-setup/trade-url', 'alice', 'DELETE')).status, 200);
    assert.equal((await req('/me', 'alice')).data.trade_setup.configured, false);
    assert.equal((await req('/trades', 'alice', 'POST', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] })).data.error, 'TRADE_URL_REQUIRED');
    assert.equal((await req('/trades', 'bob', 'POST', { recipientId: 'alice', offeredAssetIds: ['b-knife'], requestedAssetIds: ['a-knife'] })).data.error, 'COUNTERPARTY_NOT_READY');
    assert.equal((await req('/listings', 'alice', 'POST', { assetId: 'a-vulcan', wants: { kind: 'open' } })).data.error, 'TRADE_URL_REQUIRED');
    assert.equal((await req('/requests', 'alice', 'POST', { target: { kind: 'any' }, offeredAssetIds: ['a-knife'] })).data.error, 'TRADE_URL_REQUIRED');

    const bad = [
      'https://steamcommunity.com.evil.example/tradeoffer/new/?partner=123456789&token=SecretTok-42',
      'http://steamcommunity.com/tradeoffer/new/?partner=123456789&token=SecretTok-42',
      'https://steamcommunity.com/tradeoffer/new/?partner=123456789',
      'https://steamcommunity.com/tradeoffer/new/?partner=123456789&token=SecretTok-42&x=1',
      'https://steamcommunity.com/tradeoffer/new/?partner=123456789&token=Secret%20Tok',
      'https://steamcommunity.com/tradeoffer/new/?partner=99999999999&token=SecretTok-42',
      'javascript:alert(1)',
    ];
    for (const url of bad) {
      const r = await req('/me/trading-setup/trade-url', 'alice', 'PUT', { url });
      assert.equal(r.status, 422, url);
      assert.equal(r.data.error, 'INVALID_TRADE_URL');
      assert.doesNotMatch(r.text, /SecretTok/, 'errors never echo the token');
    }
    const saved = await req('/me/trading-setup/trade-url', 'alice', 'PUT', { url: '  ' + VALID + ' ' });
    assert.equal(saved.status, 200, saved.text);
    assert.deepEqual(saved.data, { saved: true, boundToVerifiedSteam: false });
    const after = await req('/me/trading-setup', 'alice');
    assert.equal(after.data.tradeUrl.partnerAccountId, '123456789');
    assert.doesNotMatch(after.text, /SecretTok/);
    assert.equal((await req('/trades', 'alice', 'POST', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] })).status, 201);
    assert(!JSON.stringify(logs).includes('SecretTok'), 'token never logged');
  } finally { await close(); }
});

test('handoff: nothing before agreement, recipient is told who sends, demo links are never revealed, outsiders get 404', async () => {
  const { app, close } = await makeApp(await testConfig());
  try {
    await app.listen(0, '127.0.0.1');
    const req = client(await app.getUrl() + '/api/v1');
    const t = (await req('/trades', 'alice', 'POST', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] })).data;
    assert.deepEqual((await req(`/trades/${t.id}/handoff`, 'alice')).data, { role: null, available: false, reason: 'NOT_AGREED' });
    await req(`/trades/${t.id}/accept`, 'bob', 'POST', { expectedVersion: 1 });
    const sender = await req(`/trades/${t.id}/handoff`, 'alice');
    assert.deepEqual(sender.data, { role: 'SENDER', available: false, reason: 'RECIPIENT_NOT_VERIFIED' });
    assert.doesNotMatch(sender.text, /DemoBobToken|tradeoffer/);
    // S26-I: Bob can send it too, under the same conditions.
    assert.deepEqual((await req(`/trades/${t.id}/handoff`, 'bob')).data, { role: 'SENDER', available: false, reason: 'RECIPIENT_NOT_VERIFIED' });
    assert.equal((await req(`/trades/${t.id}/handoff`, 'charlie')).status, 404);
  } finally { await close(); }
});

test('cipher: ciphertext is bound to its user and tamper-evident; the token is not stored in clear', async () => {
  const cipher = TradeTokenCipher.fromConfig(true);
  const blob = cipher.encrypt('alice', 'SecretTok-42');
  assert.equal(cipher.decrypt('alice', blob), 'SecretTok-42');
  assert.throws(() => cipher.decrypt('bob', blob), 'moving a ciphertext to another user fails');
  const [iv, tag, ct] = blob.split('.');
  const flipped = Buffer.from(ct!, 'base64'); flipped[0]! ^= 1;
  assert.throws(() => cipher.decrypt('alice', [iv, tag, flipped.toString('base64')].join('.')));
  assert.throws(() => TradeTokenCipher.fromConfig(false), /TRADE_LINK_KEY/);
  assert.throws(() => new TradeTokenCipher(Buffer.alloc(16)));

  const config = await testConfig();
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    const setup = new TradingSetupService(db, cipher);
    await setup.save('alice', VALID);
    const [row] = await db.query<{ token_ciphertext: string }>("SELECT token_ciphertext FROM steam_trading_setup WHERE user_id='alice'");
    assert(!row!.token_ciphertext.includes('SecretTok'));
  } finally { await db.close(); }
});

test('verified accounts: the URL must match the signed-in SteamID, and only then the two of an agreed trade receive the link', async () => {
  const config = await testConfig();
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    const cipher = TradeTokenCipher.fromConfig(true);
    await seedDemoTradingSetup(db, cipher);
    // Simulates identities a future approved Steam login would verify. No Steam call is made.
    await db.query("UPDATE users SET steam_id='76561198000000001',identity_verified=true WHERE id='alice'");
    await db.query("UPDATE users SET steam_id='76561198000000002',identity_verified=true WHERE id='bob'");
    const setup = new TradingSetupService(db, cipher), market = new MarketplaceService(db);
    await assert.rejects(setup.save('bob', VALID), (e: unknown) => e instanceof ApiError && e.code === 'TRADE_URL_ACCOUNT_MISMATCH');
    // Account ID = SteamID64 - 76561197960265728.
    assert.deepEqual(await setup.save('bob', 'https://steamcommunity.com/tradeoffer/new/?partner=39734274&token=BobRealTok9'), { saved: true, boundToVerifiedSteam: true });
    assert.deepEqual(await setup.save('alice', 'https://steamcommunity.com/tradeoffer/new/?partner=39734273&token=AliceTok77'), { saved: true, boundToVerifiedSteam: true });
    const t = await market.send('alice', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] });
    await market.change('bob', t.id, 'accept', 1);
    // Demo items have no Steam asset id: no prefill, the sender adds them by hand.
    assert.deepEqual(await setup.handoff('alice', t.id), { role: 'SENDER', available: true, url: 'https://steamcommunity.com/tradeoffer/new/?partner=39734274&token=BobRealTok9', recipientSteamId64: '76561198000000002', prefill: null });
    // S26-I: Bob can send it too, with Alice's link; nobody else can.
    assert.deepEqual(await setup.handoff('bob', t.id), { role: 'SENDER', available: true, url: 'https://steamcommunity.com/tradeoffer/new/?partner=39734273&token=AliceTok77', recipientSteamId64: '76561198000000001', prefill: null });
    await assert.rejects(setup.handoff('charlie', t.id), { code: 'NOT_FOUND' });
    // If the stored link stops matching the verified identity, it is not revealed.
    await db.query("UPDATE steam_trading_setup SET partner_account_id='39734275' WHERE user_id='bob'");
    assert.deepEqual(await setup.handoff('alice', t.id), { role: 'SENDER', available: false, reason: 'RECIPIENT_LINK_INVALID' });
  } finally { await db.close(); }
});

test('S15-B: the sender gets the agreed Steam asset ids for the optional extension, only while every item is still in place', async () => {
  const config = await testConfig();
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    const cipher = TradeTokenCipher.fromConfig(true);
    await seedDemoTradingSetup(db, cipher);
    await db.query("UPDATE users SET steam_id='76561198000000001',identity_verified=true WHERE id='alice'");
    await db.query("UPDATE users SET steam_id='76561198000000002',identity_verified=true WHERE id='bob'");
    const setup = new TradingSetupService(db, cipher), market = new MarketplaceService(db);
    await setup.save('bob', 'https://steamcommunity.com/tradeoffer/new/?partner=39734274&token=BobRealTok9');
    const t = await market.send('alice', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] });
    await market.change('bob', t.id, 'accept', 1);
    // Synthetic Steam asset ids (not real items), as a Steam sync would have stored them.
    await db.query("UPDATE inventory_items SET source='steam',steam_asset_id='1000001' WHERE id='a-knife'");
    await db.query("UPDATE inventory_items SET source='steam',steam_asset_id='2000001' WHERE id='b-gloves'");
    const h = await setup.handoff('alice', t.id) as { prefill: { code: string; give: { assetId: string }[]; receive: { assetId: string }[] } | null };
    assert.match(h.prefill!.code, /^ST-[A-Z0-9]{8}$/);
    assert.deepEqual(h.prefill!.give.map(x => x.assetId), ['1000001']);
    assert.deepEqual(h.prefill!.receive.map(x => x.assetId), ['2000001']);
    // S26-I: the other one gets the same offer from their own side.
    await setup.save('alice', 'https://steamcommunity.com/tradeoffer/new/?partner=39734273&token=AliceTok77');
    const b = await setup.handoff('bob', t.id) as typeof h;
    assert.deepEqual([b.prefill!.code, b.prefill!.give[0]!.assetId, b.prefill!.receive[0]!.assetId], [h.prefill!.code, '2000001', '1000001']);
    // An item that lost its Steam id (e.g. resynced away) → no prefill rather than a partial one.
    await db.query("UPDATE inventory_items SET source='demo',steam_asset_id=NULL WHERE id='b-gloves'");
    assert.equal((await setup.handoff('alice', t.id) as { prefill: unknown }).prefill, null);
  } finally { await db.close(); }
});
