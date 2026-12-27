// S20-C, S26-K: the traders who chose to appear, by the estimated value of their skins, searchable.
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
    assert.deepEqual(await who(), ['alice', 'bob', 'charlie']); assert.deepEqual(await auto.visible('s1'), { visible: false, steamProfile: true });
    await db.query("INSERT INTO user_settings(user_id) VALUES('alice')"); assert.equal((await auto.visible('alice')).visible, true, 'other settings do not answer this one');
    await auto.setVisible('alice', undefined, true); assert.equal((await auto.visible('alice')).visible, true);
    await auto.setVisible('alice', false); await auto.setVisible('s1', true); assert.deepEqual(await who(), ['bob', 'charlie', 's1']);
    await db.query("UPDATE listings SET status='closed' WHERE owner_id='bob'"); assert.deepEqual(await who(), ['charlie', 's1']);
    await db.query("INSERT INTO user_settings(user_id,show_in_traders) SELECT id,true FROM users ON CONFLICT(user_id) DO UPDATE SET show_in_traders=true");
    const list = async (q = '', actor = 'bob') => (await new TraderDirectory(db).list(actor, q)).items as unknown as Record<string, any>[];
    const all = await list();
    assert.equal(all[0]!.id, 's2', 'locked skins count too');
    assert.deepEqual(all.map(t => t.value_minor), [...all.map(t => t.value_minor)].sort((a, b) => b - a));
    assert.deepEqual(all.map(t => t.rank), all.map((_, i) => i + 1));
    assert.ok(!all.some(t => t.id === 'gone') && all.find(t => t.id === 'bob')!.mine && all.some(t => t.id === 's1' && t.value_minor === 0));
    assert.ok(!('steam_id' in all[0]!), 'the SteamID is only on the profile');
    for (const [q, id] of [['jose', 's2'], ['whlae', ''], ['whal', 's2'], ['пёт', 's1'], ['76561198000000021', 's1'], ['ALICE', 'alice'], ['alcie', '']] as const) if (id) assert.deepEqual((await list(q)).map(t => t.id), [id], q);
    assert.equal((await list('jose'))[0]!.rank, 1, 'a search keeps the real position');
    assert.deepEqual(await list('%'), []);
    await db.query("UPDATE steam_trading_setup SET inventory_visibility='NOT_PUBLIC' WHERE user_id='s2'");
    assert.equal((await list('jose'))[0]!.value_minor, 0, 'a private inventory shows no value');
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
