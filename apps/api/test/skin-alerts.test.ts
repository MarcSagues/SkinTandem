// S26-Q: news about the skins someone looks for or saved: once, only when it is true, and never about a blocked trader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { AccountService } from '../src/account.ts';
import { BlockService } from '../src/blocks.ts';
import { MAX_FAVOURITES, SkinAlerts } from '../src/skin-alerts.ts';
import { MarketplaceService } from '../src/service.ts';
import { TradeTokenCipher, seedDemoTradingSetup } from '../src/trading-setup.ts';
import { testConfig } from './db-target.ts';

async function setup() {
  const config = await testConfig(), db = await connectDb(config);
  await migrate(db, config); await seedDemoTradingSetup(db, TradeTokenCipher.fromConfig(true));
  await db.query('DELETE FROM requests'); await db.query('DELETE FROM notifications');
  const m = new MarketplaceService(db), alerts = new SkinAlerts(db, m);
  const add = (id: string, owner: string, title: string, price = 5000, more: { category?: string; float?: number; wear?: string } = {}) =>
    db.query("INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,price_minor,currency,tradable,listed,source,sampled_at,price_known) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'EUR',true,false,'demo',now(),true)", [id, owner, title.toLowerCase().replace(/[^a-z0-9]+/g, '-'), title, more.category ?? 'rifle', more.wear ?? 'FT', more.float ?? 0.2, price]);
  const list = async (asset: string, owner: string, marginPct = 0) => String((await m.createListing(owner, { assetId: asset, wants: { kind: 'open' }, marginPct } as never))!.id);
  const ask = (title: string, more = {}) => ({ target: { kind: 'skin', title }, wear: null, phase: null, maxFloat: 1, tolerance: 10, offeredAssetIds: [], ...more }) as never;
  const wish = async (user: string, dto: never) => await m.createRequest(user, dto) as unknown as { id: string };
  const news = async (user: string) => (await db.query<{ kind: string; message: string }>('SELECT kind,message FROM notifications WHERE user_id=$1 AND read_at IS NULL ORDER BY created_at', [user])).map(n => n.kind + ': ' + n.message);
  return { wish, db, m, alerts, add, list, ask, news };
}
const REDLINE = 'AK-47 | Test Redline', ASIIMOV = 'AWP | Test Asiimov';

test('a new listing that fits a request is told once; an old, wrong or own one never', async () => {
  const { wish, db, m, alerts, add, list, ask, news } = await setup();
  try {
    await add('old', 'bob', REDLINE); await list('old', 'bob');
    const r = await wish('alice', ask(REDLINE, { wear: 'FT', maxFloat: 0.25 }));
    await add('mine', 'alice', REDLINE); await list('mine', 'alice');
    await add('worn', 'bob', REDLINE, 5000, { float: 0.3 }); await list('worn', 'bob');
    await add('other', 'bob', ASIIMOV); await list('other', 'bob');
    assert.deepEqual(await alerts.run(), { matches: 0, saved: 0 });
    await add('good', 'bob', REDLINE); await list('good', 'bob');
    assert.equal((await alerts.run()).matches, 1); assert.equal((await alerts.run()).matches, 0, 'once');
    assert.deepEqual(await news('alice'), [`REQUEST_MATCH: Someone listed ${REDLINE}, which you are looking for.`]);
    assert.deepEqual(await news('bob'), []);
    // Unread: the second skin is on the same screen, so there is no second notice.
    await add('good2', 'charlie', REDLINE); await list('good2', 'charlie');
    assert.equal((await alerts.run()).matches, 0);
    // Read a moment ago: it waits, and nothing is lost.
    await m.markAllRead('alice'); await add('good3', 'charlie', REDLINE); await list('good3', 'charlie');
    assert.equal((await alerts.run()).matches, 0);
    await db.query("UPDATE notifications SET created_at=now()-interval '2 hours',read_at=now()-interval '2 hours' WHERE user_id='alice'");
    assert.equal((await alerts.run()).matches, 1); assert.equal((await news('alice')).length, 1);
    // The notice goes with the request.
    await m.deleteRequest('alice', String(r.id)); assert.deepEqual(await news('alice'), []);
    assert.equal((await db.query('SELECT 1 FROM request_alerts')).length, 0);
  } finally { await db.close(); }
});

test('paused, switched off or blocked: nothing, and no backlog afterwards', async () => {
  const { wish, db, m, alerts, add, list, ask, news } = await setup();
  try {
    const r = await wish('alice', ask(REDLINE));
    await alerts.set('alice', false); await add('a', 'bob', REDLINE); await list('a', 'bob');
    assert.equal((await alerts.run()).matches, 0);
    assert.deepEqual(await alerts.set('alice', true), { on: true }); assert.equal((await alerts.run()).matches, 0, 'what happened while it was off is not news');
    await m.setRequestActive('alice', String(r.id), false); await add('b', 'bob', REDLINE); await list('b', 'bob'); assert.equal((await alerts.run()).matches, 0);
    await m.setRequestActive('alice', String(r.id), true); assert.equal((await alerts.run()).matches, 0);
    await new BlockService(db).block('bob', 'alice'); await add('c', 'bob', REDLINE); await list('c', 'bob');
    assert.equal((await alerts.run()).matches, 0); assert.deepEqual(await news('alice'), []);
  } finally { await db.close(); }
});

test('the value and every wanted skin count, as on the Looking for page', async () => {
  const { db, m, alerts, add, list, ask, news } = await setup();
  try {
    await add('pay', 'alice', ASIIMOV, 5000);
    await m.createRequest('alice', ask(REDLINE, { offeredAssetIds: ['pay'] }));
    await add('dear', 'bob', REDLINE, 9000); await list('dear', 'bob'); assert.equal((await alerts.run()).matches, 0, 'far from the value offered');
    await add('fair', 'bob', REDLINE, 5200); await list('fair', 'bob'); assert.equal((await alerts.run()).matches, 1);
    // Two skins wanted together: only a trader who has both.
    await m.createRequest('charlie', ask('M4A4 | Test One', { alsoWant: [{ title: 'M4A4 | Test Two', phase: null, wear: null, maxFloat: 1 }] }));
    await add('one', 'bob', 'M4A4 | Test One'); await list('one', 'bob'); assert.equal((await alerts.run()).matches, 0);
    await add('two', 'bob', 'M4A4 | Test Two'); await list('two', 'bob'); assert.equal((await alerts.run()).matches, 1);
    assert.deepEqual(await news('charlie'), ['REQUEST_MATCH: 2 new listings match what you are looking for.']);
  } finally { await db.close(); }
});

test('a price set by the owner is the one that counts, also without an estimate', async () => {
  const { db, alerts, add, list, news } = await setup();
  try {
    await add('own', 'bob', REDLINE, 10_000); const id = await list('own', 'bob', 10);
    await db.query('UPDATE listings SET ask_minor=30000 WHERE id=$1', [id]); await alerts.save('alice', id);
    assert.equal((await alerts.favourites('alice'))[0]!.ask_minor, 30_000);
    await db.query("UPDATE inventory_items SET price_minor=5000 WHERE id='own'"); assert.equal((await alerts.run()).saved, 0, 'the estimate went down, the price did not');
    await db.query('UPDATE listings SET ask_minor=20000 WHERE id=$1', [id]); assert.equal((await alerts.run()).saved, 1);
    await db.query("UPDATE inventory_items SET price_known=false,price_minor=0 WHERE id='own'"); assert.equal((await alerts.favourites('alice'))[0]!.ask_minor, 20_000);
    assert.deepEqual(await news('alice'), [`SAVED_CHEAPER: A skin you saved is cheaper now: ${REDLINE}`]);
  } finally { await db.close(); }
});

test('saved skins: cheaper and gone are told once, private to whoever saved them', async () => {
  const { db, m, alerts, add, list, news } = await setup();
  try {
    await add('x', 'bob', REDLINE, 10_000); const id = await list('x', 'bob', 10);
    await assert.rejects(alerts.save('bob', id), /no longer available/, 'your own listing cannot be saved');
    assert.deepEqual(await alerts.save('alice', id), { saved: true }); await alerts.save('alice', id);
    const [f] = await alerts.favourites('alice'); assert.equal(f!.ask_minor, 11_000); assert.equal(f!.state, 'listed'); assert.equal('owner_id' in f!, false);
    assert.deepEqual(await alerts.favourites('charlie'), []);
    await db.query("UPDATE inventory_items SET price_minor=9800 WHERE id='x'"); assert.equal((await alerts.run()).saved, 0, 'a small change is not news');
    await db.query("UPDATE inventory_items SET price_minor=9000 WHERE id='x'"); assert.equal((await alerts.run()).saved, 1); assert.equal((await alerts.run()).saved, 0);
    await m.hideListing('bob', id); assert.equal((await alerts.run()).saved, 1); assert.equal((await alerts.run()).saved, 0);
    assert.deepEqual(await news('alice'), [`SAVED_CHEAPER: A skin you saved is cheaper now: ${REDLINE}`, `SAVED_GONE: A skin you saved is no longer available: ${REDLINE}`]);
    assert.equal((await alerts.favourites('alice'))[0]!.state, 'gone'); await assert.rejects(alerts.save('charlie', id), /no longer available/);
    await list('x', 'bob', 10); await alerts.run(); assert.equal((await alerts.favourites('alice'))[0]!.state, 'listed', 'back on the Market');
    await new BlockService(db).block('alice', 'bob'); assert.deepEqual(await alerts.favourites('alice'), []);
    await alerts.unsave('alice', id); assert.equal((await db.query('SELECT 1 FROM favourites')).length, 0);
  } finally { await db.close(); }
});

test('there is a limit, it is in the export, and it goes with the account', async () => {
  const { db, alerts, add, list, m, ask } = await setup();
  try {
    await db.query("INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,price_minor,currency,tradable,listed,source,sampled_at) SELECT 'n'||n,'bob','k','K | K','rifle','FT',0.2,100,'EUR',true,true,'demo',now() FROM generate_series(1,$1::int) n", [MAX_FAVOURITES]);
    await db.query("INSERT INTO listings(id,owner_id,asset_id,wanted_kind,status) SELECT 'l'||n,'bob','n'||n,'open','active' FROM generate_series(1,$1::int) n", [MAX_FAVOURITES]);
    await db.query("INSERT INTO favourites(user_id,listing_id) SELECT 'charlie','l'||n FROM generate_series(1,$1::int) n", [MAX_FAVOURITES]);
    await add('x', 'bob', REDLINE); const id = await list('x', 'bob');
    await assert.rejects(alerts.save('charlie', id), /up to 200/);
    const accounts = new AccountService(db); assert.equal((await accounts.export('charlie')).savedSkins.length, MAX_FAVOURITES);
    await m.createRequest('charlie', ask(ASIIMOV)); await add('y', 'bob', ASIIMOV); await list('y', 'bob'); await alerts.run();
    await db.query("UPDATE trades SET status='EXPIRED' WHERE 'charlie' IN (initiator_id,recipient_id) AND status IN ('AGREED','PENDING_ON_STEAM','TRADE_PROTECTION','MISMATCH')").catch(() => {});
    await accounts.remove('charlie'); assert.equal((await db.query("SELECT 1 FROM favourites WHERE user_id='charlie'")).length, 0);
    // And when the seller leaves, their listing leaves everybody's list.
    await alerts.save('alice', id); await accounts.remove('bob'); assert.deepEqual(await alerts.favourites('alice'), []);
  } finally { await db.close(); }
});
