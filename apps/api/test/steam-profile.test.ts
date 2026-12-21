// S06-G: public Steam name and avatar. Synthetic answers only; Steam is never contacted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { MarketplaceService } from '../src/service.ts';
import { AccountService } from '../src/account.ts';
import { SteamProfileSync } from '../src/steam-profile.ts';
import { SteamProfileClient, safePersonaName } from '../../../packages/steam-adapter/src/profile.ts';

const ID = '76561198000000001', HASH = 'a1'.repeat(20);
const xml = (name: string, id = ID, avatar = `https://avatars.fastly.steamstatic.com/${HASH}_medium.jpg`) =>
  `<?xml version="1.0" encoding="UTF-8"?><profile><steamID64>${id}</steamID64><steamID><![CDATA[${name}]]></steamID><avatarMedium><![CDATA[${avatar}]]></avatarMedium></profile>`;
type Reply = { status: number; body?: string; location?: string };
const client = (replies: Reply[], calls: string[] = []) => new SteamProfileClient(async url => {
  calls.push(url); const r = replies.shift()!;
  return { status: r.status, headers: { get: h => h === 'location' ? r.location ?? null : null }, text: async () => r.body ?? '' };
});

test('persona names: hidden characters go, staff look-alikes and empty names are refused', () => {
  assert.equal(safePersonaName('  Marc \u202E\u200B  の  '), 'Marc の');
  assert.equal(safePersonaName('<b>x</b>'), '<b>x</b>', 'kept as text: the web never renders names as HTML');
  assert.equal([...safePersonaName('🔥'.repeat(60))!].length, 32);
  for (const bad of ['', '\u200B\u3164', 'SkinTandem Support', 'S k i n T a n d e m', 'MODERATOR', 'Steam', 'Steam Support', 'Deleted account']) assert.equal(safePersonaName(bad), null, bad);
});

test('client: follows only the custom-URL redirect and only trusts the SteamID it asked for', async () => {
  const calls: string[] = [];
  assert.deepEqual(await client([{ status: 302, location: 'https://steamcommunity.com/id/some_one/?xml=1' }, { status: 200, body: xml('Ana') }], calls).fetchProfile(ID),
    { kind: 'OK', profile: { name: 'Ana', avatarHash: HASH } });
  assert.deepEqual(calls, [`https://steamcommunity.com/profiles/${ID}/?xml=1`, 'https://steamcommunity.com/id/some_one/?xml=1']);
  for (const replies of [
    [{ status: 302, location: 'https://evil.test/id/x/?xml=1' }], [{ status: 302, location: 'http://169.254.169.254/' }],
    [{ status: 302, location: 'https://steamcommunity.com/id/a_b/?xml=1' }, { status: 302, location: 'https://steamcommunity.com/id/c_d/?xml=1' }],
    [{ status: 200, body: xml('Eve', '76561198000000002') }], [{ status: 200, body: '<html>error</html>' }], [{ status: 429 }], [{ status: 200, body: 'x'.repeat(600_000) }],
  ] as Reply[][]) assert.deepEqual(await client(replies).fetchProfile(ID), { kind: 'UNAVAILABLE' });
  const odd = await client([{ status: 200, body: xml('Ana', ID, `https://x.test/${HASH}.svg`) }]).fetchProfile(ID);
  assert.equal(odd.kind === 'OK' && odd.profile.avatarHash, null);
});

test('refresh: verified accounts only, once a day, failures keep the last profile, deletion clears it', async () => {
  const config = { demo: true, seed: false, dataDir: 'memory://' }, db = await connectDb(config);
  try {
    await migrate(db, config);
    await db.query(`INSERT INTO users(id,steam_id,display_name,identity_verified) VALUES('u1','${ID}','Steam user 0001',true),('u2','76561198000000002','Unverified',false)`);
    const calls: string[] = [], replies: Reply[] = [{ status: 200, body: xml('Ana') }];
    const svc = new MarketplaceService(db, new SteamProfileSync(db, client(replies, calls)));
    const me = await svc.me('u1') as Record<string, unknown>;
    assert.deepEqual([me.display_name, me.avatar_hash], ['Ana', HASH]);
    await svc.me('u1'); await svc.me('u2');
    assert.equal(calls.length, 1, 'neither twice a day nor for an unverified account');
    const shown = await svc.traderProfile('u1') as Record<string, unknown>;
    assert.deepEqual([shown.display_name, shown.avatar_hash], ['Ana', HASH]);

    const expire = () => db.query("UPDATE users SET profile_checked_at=now()-interval '2 days' WHERE id='u1'");
    await expire(); replies.push({ status: 503 });
    assert.equal((await svc.me('u1') as Record<string, unknown>).display_name, 'Ana', 'a failure changes nothing');
    await svc.me('u1'); assert.equal(calls.length, 2, 'and is not retried at once');
    await expire(); replies.push({ status: 200, body: xml('SkinTandem Admin') });
    assert.equal((await svc.me('u1') as Record<string, unknown>).display_name, 'Steam user 0001');

    assert.equal(((await new AccountService(db).export('u1')).account as Record<string, unknown>).avatar_hash, HASH);
    await new AccountService(db).remove('u1');
    const [gone] = await db.query("SELECT display_name,avatar_hash,steam_id FROM users WHERE id='u1'");
    assert.deepEqual(gone, { display_name: 'Deleted account', avatar_hash: null, steam_id: null });
  } finally { await db.close(); }
});
