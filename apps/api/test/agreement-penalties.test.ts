// S25-A (ADR-017): canceling an agreement, who broke it, the ladder, and appeals. Also bulk listing of a whole inventory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate, type Database } from '../src/db.ts';
import { MarketplaceService } from '../src/service.ts';
import { ModerationService } from '../src/moderation.ts';
import { tradeCode, TradeTokenCipher, seedDemoTradingSetup } from '../src/trading-setup.ts';
import { testConfig } from './db-target.ts';

async function setup() {
  const config = await testConfig(), db = await connectDb(config);
  await migrate(db, config); await seedDemoTradingSetup(db, TradeTokenCipher.fromConfig(true));
  return { db, m: new MarketplaceService(db) };
}
/** Alice sends it on Steam, so she is the one who has to act after the agreement. */
async function agree(db: Database, m: MarketplaceService, minutesAgo = 0) {
  const t = await m.send('alice', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] });
  const a = await m.change('bob', t.id, 'accept', 1);
  m.agreementMinutes = async () => minutesAgo;
  return a;
}
const sanctions = (db: Database, u: string) => db.query<{ kind: string; days: number | null; trade_id: string }>("SELECT kind,round(extract(epoch FROM ends_at-created_at)/86400)::int AS days,trade_id FROM sanctions WHERE user_id=$1 ORDER BY created_at,id", [u]);

test('either trader cancels; the skins are free; nobody is penalized in the first 15 minutes', async () => {
  const { db, m } = await setup();
  try {
    const t = await agree(db, m);
    await assert.rejects(m.cancelAgreement('charlie', t.id, t.version));
    await assert.rejects(m.cancelAgreement('bob', t.id, t.version - 1), /reload/);
    assert.equal((await m.cancelAgreement('bob', t.id, t.version)).status, 'CLOSED_UNVERIFIED');
    assert.equal((await db.query('SELECT 1 FROM trade_reservations WHERE trade_id=$1', [t.id])).length, 0);
    assert.equal((await sanctions(db, 'bob')).length, 0);
    assert.equal((await db.query("SELECT 1 FROM notifications WHERE user_id='alice' AND kind='AGREEMENT_CANCELED'")).length, 1);
    await assert.rejects(m.cancelAgreement('bob', t.id, t.version + 1), /no longer/);
    await agree(db, m); // the same skins can be agreed again
  } finally { await db.close(); }
});

test('the ladder: warning, then 2, 7 and 30 days; lifted sanctions do not count', async () => {
  const { db, m } = await setup();
  try {
    const days: (number | null)[] = [];
    for (let i = 0; i < 5; i++) {
      const t = await agree(db, m, 60); await m.cancelAgreement('alice', t.id, t.version);
      days.push((await sanctions(db, 'alice')).at(-1)!.days);
      if (i < 4) await db.query("UPDATE sanctions SET created_at=created_at-interval '10 days',ends_at=ends_at-interval '10 days'" + (i === 2 ? ",revoked_at=now(),revoked_by='mod',revoke_note='test'" : '') + (i === 2 ? " WHERE ends_at-created_at>interval '3 days'" : ''));
      if (i === 2) await db.query("UPDATE sanctions SET ends_at=now()-interval '1 minute' WHERE ends_at>now()");
    }
    assert.deepEqual(days, [null, 2, 7, 7, 30], 'the lifted one is not counted');
    await assert.rejects(m.send('alice', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] }), /restricted/);
    assert.equal((await sanctions(db, 'bob')).length, 0);
  } finally { await db.close(); }
});

test('a day without sending: the recipient cancels and the sender is the one who broke it', async () => {
  const { db, m } = await setup();
  try {
    const t = await agree(db, m, 25 * 60);
    await m.cancelAgreement('bob', t.id, t.version);
    assert.deepEqual((await sanctions(db, 'alice')).map(s => [s.kind, s.trade_id]), [['WARNING', t.id]]);
    assert.equal((await sanctions(db, 'bob')).length, 0);
    assert.equal((await db.query("SELECT 1 FROM trade_events WHERE trade_id=$1 AND kind='AGREEMENT_NOT_SENT'", [t.id])).length, 1);
  } finally { await db.close(); }
});

test('with an offer on Steam it cannot be canceled here; a declined one can, without penalty', async () => {
  const { db, m } = await setup();
  try {
    const t = await agree(db, m, 25 * 60), see = (state: string, at: number) => m.observeSteam('alice', [{ code: tradeCode(t.id), offerId: '5550001', state, seenAt: new Date(Date.now() - at).toISOString() }]);
    await see('ACTIVE', 60_000);
    await assert.rejects(m.cancelAgreement('bob', t.id, t.version), /offer on Steam/);
    await see('DECLINED', 0);
    await m.cancelAgreement('alice', t.id, t.version);
    assert.equal((await db.query('SELECT 1 FROM sanctions')).length, 0);
  } finally { await db.close(); }
});

test('automatic sanctions show up for moderators, can be appealed and lifted', async () => {
  const { db, m } = await setup();
  try {
    const t = await agree(db, m, 60), mod = new ModerationService(db);
    await m.cancelAgreement('alice', t.id, t.version);
    const [mine] = await mod.mySanctions('alice') as unknown as { id: string }[];
    await mod.appeal('alice', mine!.id, 'Bob asked me to cancel');
    const o = await mod.sanctionsOverview('mod') as unknown as { appeals: { id: string; issued_by_name: string; canResolve: boolean }[]; sanctions: unknown[] };
    assert.deepEqual([o.appeals[0]!.issued_by_name, o.appeals[0]!.canResolve, o.sanctions.length], ['SkinTandem (automatic)', true, 1]);
    await mod.resolveAppeal('mod', o.appeals[0]!.id, { decision: 'REVOKED', note: 'Agreed by both' });
    assert.equal((await db.query('SELECT 1 FROM sanctions WHERE revoked_at IS NULL')).length, 0);
  } finally { await db.close(); }
});

test('1000 skins are listed and taken off the Market in one request each', async () => {
  const { db, m } = await setup();
  try {
    await db.query("INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,price_minor,currency,tradable,listed,source,sampled_at) SELECT 'bulk-'||n,'alice','ak-47-redline','AK-47 | Redline','rifle','FT',0.2,1000,'EUR',true,false,'demo',now() FROM generate_series(1,999) n");
    const ids = Array.from({ length: 999 }, (_, i) => 'bulk-' + (i + 1));
    const started = Date.now(), r = await m.createListings('alice', { assetIds: [...ids, 'b-gloves'], marginPct: 5, maxDiscountPct: null, wants: { kind: 'open' } });
    assert.deepEqual([r.listed.length, r.skipped], [999, [{ assetId: 'b-gloves', code: 'ASSET_UNAVAILABLE' }]]);
    assert.ok(Date.now() - started < 5000);
    assert.equal((await m.closeListings('alice', [...ids, 'b-gloves'])).closed.length, 999);
    assert.equal((await db.query("SELECT 1 FROM inventory_items WHERE id LIKE 'bulk-%' AND listed")).length, 0);
    assert.equal((await db.query("SELECT 1 FROM listings WHERE asset_id='b-gloves' AND status='closed'")).length, 0, 'never touches another trader');
  } finally { await db.close(); }
});
