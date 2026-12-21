// S16-B (ADR-014 phase 3): Steam offer sightings relayed by the optional extension. Synthetic ids only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { MarketplaceService } from '../src/service.ts';
import { tradeCode, TradeTokenCipher, seedDemoTradingSetup } from '../src/trading-setup.ts';
import { testConfig } from './db-target.ts';

test('sightings are matched by trade code among the actor\'s own trades, stored per observer and never change the trade', async () => {
  const config = await testConfig();
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    await seedDemoTradingSetup(db, TradeTokenCipher.fromConfig(true));
    const market = new MarketplaceService(db);
    const t = await market.send('alice', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] });
    const code = tradeCode(t.id), now = new Date().toISOString();
    // Not agreed yet → unknown (only agreed trades can be on Steam).
    assert.deepEqual((await market.observeSteam('bob', [{ code, offerId: '5550001', state: 'ACTIVE', seenAt: now }])).ignored.map(x => x.reason), ['UNKNOWN_TRADE']);
    await market.change('bob', t.id, 'accept', 1);
    // The recipient may see the incoming offer before the sender reports it.
    assert.equal((await market.observeSteam('bob', [{ code, offerId: '5550001', state: 'ACTIVE', seenAt: now }])).accepted.length, 1);
    // Outsiders and unknown codes are ignored.
    assert.deepEqual((await market.observeSteam('charlie', [{ code, offerId: '5550001', state: 'ACCEPTED', seenAt: now }])).ignored.map(x => x.reason), ['UNKNOWN_TRADE']);
    assert.deepEqual((await market.observeSteam('bob', [{ code: 'ST-ZZZZZZZZ', offerId: '1', state: 'ACCEPTED', seenAt: now }])).ignored.map(x => x.reason), ['UNKNOWN_TRADE']);
    // Too old or in the future.
    assert.deepEqual((await market.observeSteam('bob', [{ code, offerId: '5550001', state: 'ACCEPTED', seenAt: '2020-01-01T00:00:00.000Z' }])).ignored.map(x => x.reason), ['OUT_OF_RANGE']);
    // Once a Steam offer id is reported, a sighting of another offer is ignored.
    const agreed = await market.detail('alice', t.id);
    await market.change('alice', t.id, 'link', agreed.version, '5550001');
    assert.deepEqual((await market.observeSteam('alice', [{ code, offerId: '5559999', state: 'ACCEPTED', seenAt: now }])).ignored.map(x => x.reason), ['OTHER_OFFER']);
    const later = new Date(Date.now() + 1000).toISOString();
    assert.equal((await market.observeSteam('bob', [{ code, offerId: '5550001', state: 'ACCEPTED', seenAt: later }])).accepted.length, 1);
    // An older sighting does not overwrite a newer one.
    await market.observeSteam('bob', [{ code, offerId: '5550001', state: 'ACTIVE', seenAt: now }]);
    const d = await market.detail('alice', t.id) as unknown as { status: string; steamVerification: string; steamObservations: { observerId: string; state: string }[]; events: { kind: string }[] };
    assert.deepEqual(d.steamObservations.map(o => [o.observerId, o.state]), [['bob', 'ACCEPTED']]);
    assert.equal(d.status, 'PENDING_ON_STEAM', 'status unchanged');
    assert.equal(d.steamVerification, 'REPORTED', 'still not verified');
    assert.deepEqual(d.events.filter(e => e.kind.startsWith('STEAM_SEEN_')).map(e => e.kind), ['STEAM_SEEN_ACTIVE', 'STEAM_SEEN_ACCEPTED']);
    const list = await market.listTrades('alice') as { id: string; steam_seen: { state: string; observerId: string } | null }[];
    assert.deepEqual({ ...list.find(x => x.id === t.id)!.steam_seen, seenAt: undefined, offerId: undefined }, { state: 'ACCEPTED', observerId: 'bob', seenAt: undefined, offerId: undefined });
  } finally { await db.close(); }
});

test('S16-C: when both traders\' browsers see the same offer accepted, the trade closes (unverified) and both are notified', async () => {
  const config = await testConfig();
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    await seedDemoTradingSetup(db, TradeTokenCipher.fromConfig(true));
    const market = new MarketplaceService(db);
    const t = await market.send('alice', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] });
    const code = tradeCode(t.id), at = (s: number) => new Date(Date.now() + s * 1000).toISOString();
    await market.change('bob', t.id, 'accept', 1);
    // One browser only: shown, not closed.
    await market.observeSteam('bob', [{ code, offerId: '5550001', state: 'ACCEPTED', seenAt: at(0) }]);
    assert.equal((await market.detail('alice', t.id)).status, 'AGREED');
    // The other browser sees a DIFFERENT offer accepted: no closure.
    await market.observeSteam('alice', [{ code, offerId: '5559999', state: 'ACCEPTED', seenAt: at(1) }]);
    assert.equal((await market.detail('alice', t.id)).status, 'AGREED');
    // Same offer from both: closed in SkinTandem, offer id linked, reservations released, both notified.
    await market.observeSteam('alice', [{ code, offerId: '5550001', state: 'ACCEPTED', seenAt: at(2) }]);
    const d = await market.detail('alice', t.id) as unknown as { status: string; steamOfferId: string; steamVerification: string | undefined; events: { kind: string }[] };
    assert.equal(d.status, 'CLOSED_UNVERIFIED');
    assert.equal(d.steamOfferId, '5550001');
    assert.notEqual(d.steamVerification, 'VERIFIED', 'never Steam evidence');
    assert.ok(d.events.some(e => e.kind === 'STEAM_ACCEPTED_BY_BOTH'));
    assert.equal((await db.query('SELECT 1 FROM trade_reservations WHERE trade_id=$1', [t.id])).length, 0);
    for (const u of ['alice', 'bob']) assert.equal((await db.query("SELECT 1 FROM notifications WHERE user_id=$1 AND trade_id=$2 AND kind='STEAM_ACCEPTED_BY_BOTH'", [u, t.id])).length, 1, u);
    const row = (await market.listTrades('bob') as { id: string; steam_accepted_both: boolean }[]).find(x => x.id === t.id)!;
    assert.equal(row.steam_accepted_both, true);
  } finally { await db.close(); }
});
