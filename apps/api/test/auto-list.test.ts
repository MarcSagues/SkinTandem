// S25-C: new skins are listed by themselves only for whoever asked, and what they take off stays off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { AutoList } from '../src/auto-list.ts';
import { MarketplaceService } from '../src/service.ts';
import { TraderDirectory } from '../src/trader-directory.ts';
import { TradeTokenCipher, seedDemoTradingSetup } from '../src/trading-setup.ts';
import { testConfig } from './db-target.ts';

test('only new, priced skins above the minimum, once, with the account\'s margin', async () => {
  const config = await testConfig(), db = await connectDb(config);
  try {
    await migrate(db, config); await seedDemoTradingSetup(db, TradeTokenCipher.fromConfig(true));
    const m = new MarketplaceService(db), auto = new AutoList(db, m);
    const add = (id: string, owner: string, price: number) => db.query("INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,price_minor,currency,tradable,listed,source,sampled_at,price_known) VALUES($1,$2,'ak-47-redline','AK-47 | Redline','rifle','FT',0.2,$3,'EUR',true,false,'demo',now(),$4)", [id, owner, price, price > 0]);
    const active = async (id: string) => (await db.query<{ m: number }>("SELECT ask_margin_pct::float8 AS m FROM listings WHERE asset_id=$1 AND status='active'", [id]))[0]?.m;
    await add('before', 'alice', 5000);
    assert.deepEqual(await auto.get('alice'), { available: true, on: false, minMinor: 0 });
    await m.saveSettings('alice', { defaultMarginPct: 12, defaultMaxDiscountPct: null });
    await auto.set('alice', true, 1000);
    await add('new', 'alice', 5000); await add('cheap', 'alice', 2); await add('unpriced', 'alice', 0); await add('bobs', 'bob', 5000);
    assert.equal(await auto.run(), 1); assert.equal(await active('new'), 12);
    for (const id of ['before', 'cheap', 'unpriced', 'bobs']) assert.equal(await active(id), undefined, id);
    await m.closeListings('alice', ['new']);
    assert.equal(await auto.run(), 0, 'taken off by hand stays off');
    await auto.set('alice', true, 0); assert.equal(await auto.run(), 1, 'a lower minimum lets the cheap one in'); assert.equal(await active('before'), undefined);
    assert.equal((await db.query("SELECT 1 FROM notifications WHERE user_id='alice' AND kind='AUTO_LISTED'")).length, 2);
    await auto.set('alice', false, 0); await add('later', 'alice', 5000); assert.equal(await auto.run(), 0);
  } finally { await db.close(); }
});

test('hiding the Steam profile removes the link and the search by SteamID, and nothing else', async () => {
  const config = await testConfig(), db = await connectDb(config), id = '76561190000000001';
  try {
    await migrate(db, config);
    await db.query("UPDATE users SET steam_id=$1,identity_verified=true WHERE id='alice'", [id]);
    const m = new MarketplaceService(db), d = new TraderDirectory(db), url = async () => (await m.traderProfile('alice') as unknown as { steam_profile_url: string | null }).steam_profile_url;
    await d.setVisible('alice', true);
    assert.ok((await url())?.endsWith(id)); assert.equal((await d.list('bob', id)).total, 1);
    assert.deepEqual(await d.setVisible('alice', undefined, false), { visible: true, steamProfile: false });
    assert.equal(await url(), null); assert.equal((await d.list('bob', id)).total, 0); assert.equal((await d.list('bob', 'alice')).total, 1);
    assert.deepEqual(await d.setVisible('alice', false), { visible: false, steamProfile: false }, 'one does not change the other');
  } finally { await db.close(); }
});
