// S20-C, S26-K: S26-AY: the traders with skins on the Market, by the estimated value of what they list, searchable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from '../src/app.ts';
import { connectDb, migrate } from '../src/db.ts';
import { TraderDirectory } from '../src/trader-directory.ts';
import { testConfig } from './db-target.ts';

test('order, search, blocks, sanctions, private inventories and leaving the list', async () => {
  const config = await testConfig(), db = await connectDb(config);
  try {
    await migrate(db, config);
    await db.query("INSERT INTO users(id,steam_id,display_name,identity_verified) VALUES('s1','76561198000000021','Пётр',true),('s2','76561198000000022','José Whale',true),('gone',NULL,'Deleted account',false)");
    await db.query("UPDATE users SET deleted_at=now() WHERE id='gone'");
    await db.query("INSERT INTO skinport_catalog(market_hash_name,variant,price_minor,observed_at,quantity) VALUES('AK-47 | Redline (Field-Tested)','',9000000,now(),50)");
    await db.query("INSERT INTO steam_trading_setup(user_id,partner_account_id,token_ciphertext,key_version,bound_steam_id,inventory_visibility,inventory_checked_at) VALUES('s2','39734294','YQ==.YQ==.YQ==',1,'76561198000000022','PUBLIC',now())");
    await db.query("INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,price_minor,currency,tradable,listed,source,sampled_at,price_known,steam_asset_id,steam_market_hash_name) VALUES('w1','s2','ak-47-redline','AK-47 | Redline','rifle','FT',0,'EUR',false,false,'steam',now(),false,'1','AK-47 | Redline (Field-Tested)')");
    // S26-AW: with skins on the Market you are in, without having to ask, until you say no.
    const auto = new TraderDirectory(db), who = async () => (await new TraderDirectory(db).list('mod')).items.map(t => (t as unknown as { id: string }).id).sort();
    assert.deepEqual(await who(), ['alice', 'bob', 'charlie']); assert.deepEqual(await auto.visible('s1'), { visible: true, steamProfile: true }, 'allowed, but not shown until they list something');
    await db.query("INSERT INTO user_settings(user_id) VALUES('alice')"); assert.equal((await auto.visible('alice')).visible, true, 'other settings do not answer this one');
    await auto.setVisible('alice', undefined, true); assert.equal((await auto.visible('alice')).visible, true);
    await auto.setVisible('alice', false); await auto.setVisible('s1', true); assert.deepEqual(await who(), ['bob', 'charlie']);
    await db.query("UPDATE listings SET status='closed' WHERE owner_id='bob'"); assert.deepEqual(await who(), ['charlie']);
    await db.query("UPDATE listings SET status='active' WHERE owner_id='bob'"); await auto.setVisible('alice', true);
    // Only what is on the Market counts: the best skin of s2 stays unseen until they list it.
    assert.ok(!(await who()).includes('s2'));
    const bob = (await auto.list('bob', 'bob')).items[0] as unknown as { value_minor: number; skins: number; items: unknown[] };
    const [mine] = await db.query<{ v: string; n: number }>("SELECT sum(i.price_minor)::text AS v,count(*)::int AS n FROM listings l JOIN inventory_items i ON i.id=l.asset_id WHERE l.owner_id='bob' AND l.status='active'");
    assert.equal(bob.value_minor, Number(mine!.v)); assert.equal(bob.skins, mine!.n); assert.equal(bob.items.length, Math.min(4, mine!.n));
    const [has] = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM inventory_items WHERE owner_id='bob'"); assert.ok(has!.n > mine!.n, 'bob has more than he lists');
    await db.query("INSERT INTO listings(id,owner_id,asset_id,wanted_kind,status) VALUES('lw1','s2','w1','open','active')");
    await db.query("INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,price_minor,currency,tradable,listed,source,sampled_at,price_known) VALUES('p1','s1','x','Sticker | X','sticker','No wear',0,0,'EUR',true,true,'demo',now(),false)");
    await db.query("INSERT INTO listings(id,owner_id,asset_id,wanted_kind,status) VALUES('lp1','s1','p1','open','active')");
    await db.query("INSERT INTO user_settings(user_id,show_in_traders) SELECT id,true FROM users ON CONFLICT(user_id) DO UPDATE SET show_in_traders=true");
    const list = async (q = '', actor = 'bob') => (await new TraderDirectory(db).list(actor, q)).items as unknown as Record<string, any>[];
    const all = await list();
    assert.equal(all[0]!.id, 's2', 'the most valuable listing goes first');
    assert.deepEqual(all.map(t => t.value_minor), [...all.map(t => t.value_minor)].sort((a, b) => b - a));
    assert.deepEqual(all.map(t => t.rank), all.map((_, i) => i + 1));
    assert.ok(!all.some(t => t.id === 'gone') && all.find(t => t.id === 'bob')!.mine && all.some(t => t.id === 's1' && t.value_minor === 0));
    assert.ok(!('steam_id' in all[0]!), 'the SteamID is only on the profile');
    for (const [q, id] of [['jose', 's2'], ['whlae', ''], ['whal', 's2'], ['пёт', 's1'], ['76561198000000021', 's1'], ['ALICE', 'alice'], ['alcie', '']] as const) if (id) assert.deepEqual((await list(q)).map(t => t.id), [id], q);
    assert.equal((await list('jose'))[0]!.rank, 1, 'a search keeps the real position');
    assert.deepEqual(await list('%'), []);
    await db.query("UPDATE steam_trading_setup SET inventory_visibility='NOT_PUBLIC' WHERE user_id='s2'");
    assert.deepEqual(await list('jose'), [], 'a private inventory shows nothing');
    await db.query("INSERT INTO user_blocks(blocker_id,blocked_id) VALUES('alice','bob')");
    assert.deepEqual(await list('alice'), []); assert.deepEqual(await list('bob', 'alice'), []);
    await db.query('DELETE FROM user_blocks');
    const directory = new TraderDirectory(db);
    assert.deepEqual(await directory.visible('alice'), { visible: true, steamProfile: true });
    await directory.setVisible('alice', false); assert.equal((await directory.list('bob', 'alice')).total, 0);
    await directory.setVisible('alice', true); assert.equal((await directory.list('bob', 'alice')).total, 1);
    await db.query("INSERT INTO sanctions(id,user_id,kind,note,issued_by,ends_at) VALUES('x','alice','RESTRICTED','x','mod',now()+interval '1 day')");
    assert.deepEqual(await list('alice'), []);
  } finally { await db.close(); }
});
test('S26-BB: nobody shows what they no longer list, however old the remembered ranking is', async () => {
  const config = await testConfig(), db = await connectDb(config);
  try {
    await migrate(db, config);
    type Row = { id: string; mine: boolean; skins: number; value_minor: number; rank: number };
    const live = new TraderDirectory(db, true), see = async (actor: string) => (await live.list(actor)).items as unknown as Row[]; // as in production
    assert.deepEqual((await see('alice')).map(t => t.id).sort(), ['alice', 'bob', 'charlie']);
    const before = (await see('alice')).find(t => t.mine)!;
    const [one] = await db.query<{ id: string }>("SELECT id FROM listings WHERE owner_id='alice' AND status='active' ORDER BY id LIMIT 1");
    await db.query("UPDATE listings SET status='closed' WHERE id=$1", [one!.id]);
    const less = (await see('alice')).find(t => t.mine);
    if (before.skins > 1) assert.equal(less!.skins, before.skins - 1, 'your own row counts what you list now');
    await db.query("UPDATE listings SET status='closed' WHERE owner_id IN ('alice','bob')");
    assert.deepEqual((await see('alice')).map(t => t.id), ['charlie'], 'without skins you are out at once');
    const other = await live.list('charlie'); assert.deepEqual((other.items as unknown as Row[]).map(t => t.id), ['charlie']); assert.equal(other.total, 1, 'and for the others too');
    await db.query("UPDATE listings SET status='active' WHERE owner_id='alice'");
    const back = await see('alice'); assert.ok(back.some(t => t.mine)); assert.deepEqual(back.map(t => t.rank), back.map((_, i) => i + 1));
    assert.deepEqual(back.map(t => t.value_minor), [...back.map(t => t.value_minor)].sort((a, b) => b - a), 'and in its place');
  } finally { await db.close(); }
});
test('HTTP: needs a session and bounds its input', async () => {
  const { app, close } = await makeApp(await testConfig());
  try {
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl() + '/api/v1', origin = 'http://127.0.0.1:3000';
    assert.equal((await fetch(url + '/traders')).status, 401);
    const login = await fetch(url + '/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ actor: 'alice' }) });
    const headers = { cookie: login.headers.get('set-cookie')!.split(';')[0]!, origin, 'content-type': 'application/json', 'x-csrf-token': (await login.json() as { csrfToken: string }).csrfToken };
    assert.deepEqual((await (await fetch(url + '/traders', { headers })).json() as { items: { id: string }[] }).items.map(t => t.id).sort(), ['alice', 'bob', 'charlie']);
    await fetch(url + '/me/directory', { method: 'PATCH', headers, body: JSON.stringify({ visible: true }) });
    const ok = await fetch(url + '/traders?q=alice&offset=0', { headers });
    assert.equal(ok.status, 200); assert.equal((await ok.json() as { items: { id: string }[] }).items[0]!.id, 'alice');
    for (const bad of ['offset=-1', 'offset=x', 'q=' + 'a'.repeat(65), 'evil=1']) assert.equal((await fetch(url + '/traders?' + bad, { headers })).status, 422, bad);
    assert.deepEqual(await (await fetch(url + '/me/directory', { method: 'PATCH', headers, body: JSON.stringify({ visible: false }) })).json(), { visible: false, steamProfile: true });
    assert.equal((await fetch(url + '/traders/bob', { headers })).status, 200, 'profiles still answer');
  } finally { await close(); }
});
