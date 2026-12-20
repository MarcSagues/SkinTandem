import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from '../src/app.ts';
import { connectDb, migrate } from '../src/db.ts';
import { activeRestriction, assertCanTrade } from '../src/restrictions.ts';
import { ApiError } from '../src/errors.ts';
import { testConfig } from './db-target.ts';

const origin = 'http://127.0.0.1:3000';
function sessionClient(url: string) {
  const sessions = new Map<string, Promise<{ cookie: string; csrfToken: string }>>();
  const login = async (actor: string) => {
    const r = await fetch(url + '/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ actor }) });
    assert.equal(r.status, 200);
    const d = await r.json() as { csrfToken: string };
    return { cookie: r.headers.get('set-cookie')!.split(';')[0]!, csrfToken: d.csrfToken };
  };
  return async (path: string, actor?: string, method = 'GET', body?: unknown) => {
    const headers: Record<string, string> = { 'content-type': 'application/json', origin };
    if (actor) {
      if (!sessions.has(actor)) sessions.set(actor, login(actor));
      const s = await sessions.get(actor)!;
      headers.cookie = s.cookie; headers['x-csrf-token'] = s.csrfToken;
    }
    const res = await fetch(url + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, data: await res.json() as any };
  };
}
async function withApi(fn: (req: ReturnType<typeof sessionClient>) => Promise<void>) {
  const { app, close } = await makeApp(await testConfig());
  try { await app.listen(0, '127.0.0.1'); await fn(sessionClient(await app.getUrl() + '/api/v1')); } finally { await close(); }
}
const kinds = (rows: any[]) => rows.map(r => r.kind);

test('restriction: blocks new trading for the user and with them, keeps wind-down and appeal paths, hides their listings', async () => withApi(async req => {
  const offer = await req('/trades', 'alice', 'POST', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] });
  assert.equal(offer.status, 201);
  const report = (await req('/reports', 'alice', 'POST', { targetKind: 'USER', targetId: 'bob', reason: 'SCAM_ATTEMPT' })).data;
  assert.equal((await req('/listings', 'alice')).data.filter((l: any) => !l.mine).length, 3);
  const communityBefore = (await req('/requests/community', 'charlie')).data.length;

  // Validation and permissions.
  assert.equal((await req('/admin/sanctions', 'alice', 'POST', { userId: 'bob', kind: 'WARNING', note: 'x' })).data.error, 'MODERATOR_REQUIRED');
  assert.equal((await req('/admin/sanctions', 'mod', 'POST', { userId: 'mod', kind: 'WARNING', note: 'x' })).data.error, 'CONFLICT_OF_INTEREST');
  assert.equal((await req('/admin/sanctions', 'mod', 'POST', { userId: 'bob', kind: 'RESTRICTED', note: 'x' })).status, 422, 'duration required');
  assert.equal((await req('/admin/sanctions', 'mod', 'POST', { userId: 'bob', kind: 'RESTRICTED', note: 'x', days: 120 })).status, 422, 'max 90 days');
  assert.equal((await req('/admin/sanctions', 'mod', 'POST', { userId: 'charlie', kind: 'WARNING', note: 'x', reportId: report.id })).data.error, 'CASE_MISMATCH');

  const issued = await req('/admin/sanctions', 'mod', 'POST', { userId: 'bob', kind: 'RESTRICTED', note: 'Asked for payment outside Steam.', days: 7, reportId: report.id });
  assert.equal(issued.status, 201, JSON.stringify(issued.data));
  assert.equal(issued.data.closedReports, 1, 'the linked report is closed as actioned');
  assert.equal((await req('/admin/queue', 'mod')).data.reports.length, 0);
  assert((await req('/notifications', 'alice')).data.some((n: any) => n.kind === 'REPORT_REVIEWED'));
  const days = (Date.parse(issued.data.ends_at) - Date.parse(issued.data.created_at)) / 86_400_000;
  assert(Math.abs(days - 7) < 0.01);
  assert.equal((await req('/admin/sanctions', 'mod', 'POST', { userId: 'bob', kind: 'RESTRICTED', note: 'again', days: 3 })).data.error, 'ALREADY_RESTRICTED');

  const me = (await req('/me', 'bob')).data;
  assert.equal(me.restriction.id, issued.data.id);
  assert((await req('/notifications', 'bob')).data.some((n: any) => n.kind === 'SANCTION_ISSUED' && /outside Steam/.test(n.message)));

  // Blocked for the restricted user.
  const blocked = [
    await req(`/trades/${offer.data.id}/accept`, 'bob', 'POST', { expectedVersion: 1 }),
    await req(`/trades/${offer.data.id}/messages`, 'bob', 'POST', { body: 'hola' }),
    await req('/trades', 'bob', 'POST', { recipientId: 'charlie', offeredAssetIds: ['b-knife'], requestedAssetIds: ['c-knife'] }),
    await req('/listings', 'bob', 'POST', { assetId: 'b-redline', wants: { kind: 'open' } }),
    await req('/requests/r-b-any-knife/active', 'bob', 'PATCH', { active: true }),
  ];
  assert.deepEqual(blocked.map(r => r.data.error), Array(5).fill('ACCOUNT_RESTRICTED'));
  // Others cannot start or close new deals with them, and are not told why.
  const withBob = await req('/trades', 'charlie', 'POST', { recipientId: 'bob', offeredAssetIds: ['c-knife'], requestedAssetIds: ['b-knife'] });
  assert.equal(withBob.data.error, 'COUNTERPARTY_RESTRICTED');
  assert.doesNotMatch(withBob.data.message, /outside Steam|restricted until/);
  // Their listings and requests disappear from the market while restricted.
  const market = (await req('/listings', 'alice')).data;
  assert.equal(market.some((l: any) => l.owner_id === 'bob'), false);
  assert.equal((await req('/requests/community', 'charlie')).data.length, communityBefore - 1);
  // Still allowed: read, decline, hide a listing, report, see own sanctions.
  assert.equal((await req('/trades', 'bob')).status, 200);
  assert.equal((await req(`/trades/${offer.data.id}/decline`, 'bob', 'POST', { expectedVersion: 1 })).status, 201);
  const bobListing = (await req('/me/inventory', 'bob')).data.find((i: any) => i.listing_id).listing_id;
  assert.equal((await req('/listings/' + bobListing, 'bob', 'DELETE')).status, 200);
  assert.equal((await req('/reports', 'bob', 'POST', { targetKind: 'USER', targetId: 'alice', reason: 'HARASSMENT' })).status, 201);
  const mine = (await req('/me/sanctions', 'bob')).data;
  assert.deepEqual(kinds(mine), ['RESTRICTED']);
  assert.equal(mine[0].active, true);
  // Not public: the trader profile carries no sanction data.
  assert.doesNotMatch(JSON.stringify((await req('/traders/bob', 'alice')).data), /sanction|restrict/i);
}));

test('appeal: one per sanction, decided only by a second moderator; revoking restores trading', async () => withApi(async req => {
  const s = (await req('/admin/sanctions', 'mod', 'POST', { userId: 'bob', kind: 'RESTRICTED', note: 'Spam offers', days: 3 })).data;
  assert.equal((await req(`/me/sanctions/${s.id}/appeal`, 'charlie', 'POST', { note: 'not mine' })).status, 404);
  const appeal = await req(`/me/sanctions/${s.id}/appeal`, 'bob', 'POST', { note: 'Those were real offers, see my trade history.' });
  assert.equal(appeal.status, 201, JSON.stringify(appeal.data));
  assert.equal((await req(`/me/sanctions/${s.id}/appeal`, 'bob', 'POST', { note: 'again' })).data.error, 'APPEAL_EXISTS');
  assert.equal((await req(`/admin/sanctions/${s.id}/revoke`, 'mod', 'POST', { note: 'changed my mind' })).data.error, 'APPEAL_PENDING');
  assert.equal((await req(`/admin/appeals/${appeal.data.id}/resolve`, 'mod', 'POST', { decision: 'REVOKED', note: 'x' })).data.error, 'SECOND_MODERATOR_REQUIRED');
  const overview = (await req('/admin/sanctions', 'mod2')).data;
  assert.equal(overview.appeals.length, 1);
  assert.equal(overview.appeals[0].canResolve, true);
  assert.equal((await req('/admin/sanctions', 'mod')).data.appeals[0].canResolve, false);
  const decided = await req(`/admin/appeals/${appeal.data.id}/resolve`, 'mod2', 'POST', { decision: 'REVOKED', note: 'Offers were legitimate.' });
  assert.equal(decided.status, 201, JSON.stringify(decided.data));
  assert.equal((await req(`/admin/appeals/${appeal.data.id}/resolve`, 'mod2', 'POST', { decision: 'UPHELD', note: 'x' })).data.error, 'ALREADY_RESOLVED');
  assert.equal((await req('/me', 'bob')).data.restriction, null);
  assert((await req('/notifications', 'bob')).data.some((n: any) => n.kind === 'APPEAL_DECIDED' && /legitimate/.test(n.message)));
  assert.equal((await req('/listings', 'alice')).data.some((l: any) => l.owner_id === 'bob'), true, 'listings visible again');
  assert.equal((await req('/trades', 'bob', 'POST', { recipientId: 'charlie', offeredAssetIds: ['b-knife'], requestedAssetIds: ['c-knife'] })).status, 201);
  const mine = (await req('/me/sanctions', 'bob')).data[0];
  assert.equal(mine.active, false);
  assert.equal(mine.appeal_status, 'REVOKED');
}));

test('listing removal closes exactly that listing; warnings do not restrict; revocation is audited once', async () => withApi(async req => {
  const charlieListing = (await req('/listings', 'alice')).data.find((l: any) => l.owner_id === 'charlie').listing_id;
  assert.equal((await req('/admin/sanctions', 'mod', 'POST', { userId: 'charlie', kind: 'LISTING_REMOVED', note: 'x' })).status, 422, 'listing required');
  assert.equal((await req('/admin/sanctions', 'mod', 'POST', { userId: 'bob', kind: 'LISTING_REMOVED', listingId: charlieListing, note: 'x' })).status, 404, 'listing must belong to the user');
  const removed = await req('/admin/sanctions', 'mod', 'POST', { userId: 'charlie', kind: 'LISTING_REMOVED', listingId: charlieListing, note: 'Float shown does not match the item.' });
  assert.equal(removed.status, 201, JSON.stringify(removed.data));
  assert.equal((await req('/listings', 'alice')).data.some((l: any) => l.owner_id === 'charlie'), false);
  assert.equal((await req('/me/inventory', 'charlie')).data.find((i: any) => i.id === 'c-knife').listed, false);
  assert((await req('/notifications', 'charlie')).data.some((n: any) => n.kind === 'SANCTION_ISSUED' && /Butterfly Knife/.test(n.message)));
  assert.equal((await req('/me', 'charlie')).data.restriction, null, 'removal is not a restriction');

  const warning = (await req('/admin/sanctions', 'mod', 'POST', { userId: 'alice', kind: 'WARNING', note: 'Keep the chat respectful.' })).data;
  assert.equal((await req('/trades', 'alice', 'POST', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] })).status, 201, 'a warning does not block trading');
  assert.equal((await req(`/admin/sanctions/${warning.id}/revoke`, 'mod', 'POST', { note: 'Issued to the wrong account.' })).status, 201);
  assert.equal((await req(`/admin/sanctions/${warning.id}/revoke`, 'mod2', 'POST', { note: 'again' })).data.error, 'ALREADY_REVOKED');
  assert((await req('/notifications', 'alice')).data.some((n: any) => n.kind === 'SANCTION_REVOKED'));
  const active = (await req('/admin/sanctions', 'mod')).data.sanctions;
  assert.deepEqual(kinds(active), ['LISTING_REMOVED'], 'revoked warning leaves the active list');
}));

test('a restriction ends on its own at ends_at, using the database clock', async () => {
  const config = await testConfig();
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    await db.query("INSERT INTO sanctions(id,user_id,kind,note,issued_by,created_at,ends_at) VALUES('s-past','bob','RESTRICTED','old','mod',now()-interval '3 days',now()-interval '1 day')");
    assert.equal(await activeRestriction(db, 'bob'), undefined);
    await assertCanTrade(db, 'alice', 'bob');
    await db.query("INSERT INTO sanctions(id,user_id,kind,note,issued_by,ends_at) VALUES('s-now','bob','RESTRICTED','current','mod',now()+interval '1 hour')");
    await assert.rejects(assertCanTrade(db, 'bob'), (e: unknown) => e instanceof ApiError && e.code === 'ACCOUNT_RESTRICTED');
    await assert.rejects(assertCanTrade(db, 'alice', 'bob'), (e: unknown) => e instanceof ApiError && e.code === 'COUNTERPARTY_RESTRICTED');
  } finally { await db.close(); }
});
