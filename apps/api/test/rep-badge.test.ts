import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { MarketplaceService } from '../src/service.ts';
import { RepBadgeService } from '../src/rep-badge.ts';
import { TraderDirectory } from '../src/trader-directory.ts';
import { testConfig } from './db-target.ts';

test('S26-AC: a trader asks, a moderator decides by hand, and the badge shows only after a yes', async () => {
  const config = await testConfig({ demo: true }), db = await connectDb(config);
  try {
    await migrate(db, config);
    const b = new RepBadgeService(db), svc = new MarketplaceService(db);
    const code = (c: string) => (e: unknown) => JSON.stringify(e).includes(c) || (e as { code?: string }).code === c;
    const shown = async () => (await svc.traderProfile('bob') as unknown as { rep_badge_at: unknown }).rep_badge_at;
    const notes = async (u: string) => Number((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM notifications WHERE user_id=$1 AND (kind='REP_BADGE' OR message LIKE '%asking to be confirmed%')", [u]))[0]!.n);
    await assert.rejects(b.request('bob'), code('STEAM_REQUIRED'));
    await db.query("UPDATE users SET identity_verified=true,steam_id=CASE id WHEN 'bob' THEN '76561198000000002' WHEN 'alice' THEN '76561198000000001' ELSE '76561198000000009' END WHERE id IN ('alice','bob','mod')");
    await assert.rejects(b.request('mod'), code('STAFF_ACCOUNT'));
    assert.equal((await b.request('bob')).status, 'PENDING'); await b.request('bob'); await b.request('alice');
    assert.equal(await notes('mod'), 1, 'one unread notice for the moderator, not one per request');
    assert.equal(await shown(), null);
    await assert.rejects(b.list('alice'), code('MODERATOR_REQUIRED')); await assert.rejects(b.decide('alice', 'bob', true), code('MODERATOR_REQUIRED'));
    assert.equal((await b.list('mod')).find(r => (r as { user_id?: string }).user_id === 'bob')?.rep_url, 'https://csgo-rep.com/profile/76561198000000002');
    await b.decide('mod', 'bob', true);
    assert.ok(await shown()); assert.equal(await notes('bob'), 1);
    await assert.rejects(b.decide('mod', 'bob', true), code('ALREADY_DECIDED'));
    const market = await svc.market('alice') as unknown as { owner_id: string; owner_rep_at: unknown; listing_id: string }[], his = market.find(x => x.owner_id === 'bob')!;
    assert.ok(his.owner_rep_at, 'on his listings');
    assert.equal('owner_rep_at' in (await svc.publicListing(his.listing_id) as object), false, 'a visitor learns nothing about the owner');
    const dir = new TraderDirectory(db); for (const u of ['alice', 'bob']) await dir.setVisible(u, true); await dir.setVisible('charlie', false);
    const names = async (only: boolean) => (await dir.list('alice', '', 0, only)).items.map(x => [x.id, !!x.rep_badge_at]).sort();
    assert.deepEqual(await names(false), [['alice', false], ['bob', true]]);
    assert.deepEqual(await names(true), [['bob', true]]); assert.equal((await dir.list('alice', '', 0, true)).total, 1);
    await b.decide('mod', 'bob', false); assert.equal(await shown(), null);
    assert.deepEqual(await names(true), [], 'taken off at once, even while the ranking is remembered');
    assert.equal((await b.withdraw('bob')).status, 'DECLINED', 'a no cannot be erased to ask again at once');
    await assert.rejects(b.request('bob'), code('ASK_LATER'));
    await db.query("UPDATE rep_badges SET decided_at=now()-interval '15 days' WHERE user_id='bob'");
    assert.equal((await b.request('bob')).status, 'PENDING'); assert.equal((await b.withdraw('bob')).status, 'NONE');
  } finally { await db.close(); }
});
