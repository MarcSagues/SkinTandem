// S14-A: proposal → counter-offer → agreement, and concurrent acceptances on the same skins.
// Runs on PGlite by default and on a real connection pool with TEST_DATABASE_URL (pnpm test:pg).
// Demo fixtures: alice a-knife, a-vulcan · bob b-gloves, b-knife, b-redline · charlie c-knife.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from '../src/app.ts';
import { testConfig } from './db-target.ts';

const origin = 'http://127.0.0.1:3000';
type Res = { status: number; data: any };

async function withApp(run: (req: (path: string, actor: string, method?: string, body?: unknown) => Promise<Res>) => Promise<void>) {
  const { app, close } = await makeApp(await testConfig());
  try {
    await app.listen(0, '127.0.0.1');
    const url = (await app.getUrl()) + '/api/v1';
    const sessions = new Map<string, Promise<{ cookie: string; csrfToken: string }>>();
    const login = async (actor: string) => {
      const r = await fetch(url + '/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ actor }) });
      assert.equal(r.status, 200);
      return { cookie: r.headers.get('set-cookie')!.split(';')[0]!, csrfToken: ((await r.json()) as { csrfToken: string }).csrfToken };
    };
    const req = async (path: string, actor: string, method = 'GET', body?: unknown) => {
      if (!sessions.has(actor)) sessions.set(actor, login(actor));
      const s = await sessions.get(actor)!;
      const r = await fetch(url + path, { method, headers: { 'content-type': 'application/json', origin, cookie: s.cookie, 'x-csrf-token': s.csrfToken }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: r.status, data: await r.json() as any };
    };
    // Open every session first so concurrent calls only race on the trade transactions.
    for (const a of ['alice', 'bob', 'charlie']) await req('/me', a);
    await run(req);
  } finally { await close(); }
}

const send = async (req: any, from: string, to: string, offered: string[], requested: string[]) => {
  const r: Res = await req('/trades', from, 'POST', { recipientId: to, offeredAssetIds: offered, requestedAssetIds: requested });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data.id as string;
};
const reserved = async (req: any, actor: string) =>
  ((await req('/me/inventory', actor)).data as any[]).filter(i => i.reserved).map(i => i.id).sort();

test('proposal → counter-offer → acceptance: the accepted revision is the counter, and exactly its skins are reserved', async () => withApp(async req => {
  const id = await send(req, 'alice', 'bob', ['a-knife'], ['b-gloves']);
  let t = (await req('/trades/' + id, 'bob')).data;
  assert.deepEqual([t.status, t.version, t.revision.number, t.revision.proposerId], ['SENT', 1, 1, 'alice']);
  assert.equal((await req(`/trades/${id}/accept`, 'alice', 'POST', { expectedVersion: 1 })).status, 409, 'a proposer cannot accept their own revision');

  // Bob counters: he also wants Alice's AK-47 | Vulcan (offered = initiator side, requested = recipient side).
  const counter = await req(`/trades/${id}/revisions`, 'bob', 'POST', { expectedVersion: 1, offeredAssetIds: ['a-knife', 'a-vulcan'], requestedAssetIds: ['b-gloves'] });
  assert.equal(counter.status, 201, JSON.stringify(counter.data));
  t = (await req('/trades/' + id, 'alice')).data;
  assert.deepEqual([t.status, t.version, t.revision.number, t.revision.proposerId], ['COUNTERED', 2, 2, 'bob']);
  assert.deepEqual(await reserved(req, 'alice'), [], 'an offer or counter-offer reserves nothing');

  assert.equal((await req(`/trades/${id}/accept`, 'bob', 'POST', { expectedVersion: 2 })).status, 409, 'the counter-offer proposer cannot accept it');
  assert.equal((await req(`/trades/${id}/accept`, 'alice', 'POST', { expectedVersion: 1 })).status, 409, 'accepting the superseded revision 1 is refused');
  const agreed = await req(`/trades/${id}/accept`, 'alice', 'POST', { expectedVersion: 2 });
  assert.equal(agreed.status, 201, JSON.stringify(agreed.data));
  t = (await req('/trades/' + id, 'bob')).data;
  assert.deepEqual([t.status, t.acceptedRevision], ['AGREED', 2]);
  assert.deepEqual(await reserved(req, 'alice'), ['a-knife', 'a-vulcan']);
  assert.deepEqual(await reserved(req, 'bob'), ['b-gloves']);
  assert.deepEqual([...new Set(t.history.map((h: any) => h.revision))], [1, 2], 'both revisions stay in the history');
  assert.deepEqual(t.events.map((e: any) => e.kind), ['OFFER_SENT', 'REVISION_SENT', 'AGREEMENT_REACHED']);
}));

test('a counter-offer that drops the contested skin survives; one that adds it is superseded', async () => withApp(async req => {
  // T1 will win a-knife. T2's counter removes a-knife → it must stay open.
  const t1 = await send(req, 'alice', 'bob', ['a-knife'], ['b-gloves']);
  const t2 = await send(req, 'alice', 'charlie', ['a-knife'], ['c-knife']);
  assert.equal((await req(`/trades/${t2}/revisions`, 'charlie', 'POST', { expectedVersion: 1, offeredAssetIds: ['a-vulcan'], requestedAssetIds: ['c-knife'] })).status, 201);
  // T3 starts without a-knife; Bob's counter adds it → it competes now.
  const t3 = await send(req, 'alice', 'bob', ['a-vulcan'], ['b-redline']);
  assert.equal((await req(`/trades/${t3}/revisions`, 'bob', 'POST', { expectedVersion: 1, offeredAssetIds: ['a-knife', 'a-vulcan'], requestedAssetIds: ['b-redline'] })).status, 201);

  assert.equal((await req(`/trades/${t1}/accept`, 'bob', 'POST', { expectedVersion: 1 })).status, 201);
  const status = async (id: string) => (await req('/trades/' + id, 'alice')).data.status;
  assert.equal(await status(t1), 'AGREED');
  assert.equal(await status(t2), 'COUNTERED', 'the counter without a-knife is not closed');
  assert.equal(await status(t3), 'SUPERSEDED', 'the counter that added a-knife is closed');
  // T2 can still reach agreement on what it holds now.
  assert.equal((await req(`/trades/${t2}/accept`, 'alice', 'POST', { expectedVersion: 2 })).status, 201);
  assert.equal(await status(t2), 'AGREED');
  assert.deepEqual(await reserved(req, 'alice'), ['a-knife', 'a-vulcan']);
}));

test('double acceptance of the same skins at the same time: one reservation wins, the other offer is superseded without penalty', async () => withApp(async req => {
  const profileBefore = { bob: (await req('/traders/bob', 'alice')).data, charlie: (await req('/traders/charlie', 'alice')).data };
  const toBob = await send(req, 'alice', 'bob', ['a-knife'], ['b-gloves']);
  const toCharlie = await send(req, 'alice', 'charlie', ['a-knife'], ['c-knife']);
  const unrelated = await send(req, 'charlie', 'bob', ['c-knife'], ['b-redline']);

  const results = await Promise.all([
    req(`/trades/${toBob}/accept`, 'bob', 'POST', { expectedVersion: 1 }),
    req(`/trades/${toCharlie}/accept`, 'charlie', 'POST', { expectedVersion: 1 }),
  ]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409], JSON.stringify(results.map(r => r.data)));
  const loserIndex = results.findIndex(r => r.status === 409);
  // The loser's offer was superseded first, so its version moved on: VERSION_CONFLICT ("Trade changed; reload")
  // or, if the version still matched, INVALID_TRADE_STATUS. Either way: no penalty, nothing to fix on their side.
  assert.ok(['VERSION_CONFLICT', 'INVALID_TRADE_STATUS'].includes(results[loserIndex]!.data.error), JSON.stringify(results[loserIndex]!.data));
  const [winner, loser] = loserIndex === 0 ? [toCharlie, toBob] : [toBob, toCharlie];
  const loserName = loser === toBob ? 'bob' : 'charlie', loserSkin = loser === toBob ? 'b-gloves' : 'c-knife';

  const w = (await req('/trades/' + winner, 'alice')).data, l = (await req('/trades/' + loser, loserName)).data;
  assert.deepEqual([w.status, l.status], ['AGREED', 'SUPERSEDED']);
  assert.deepEqual((await reserved(req, 'alice')), ['a-knife'], 'exactly one reservation for the contested skin');

  // No penalty: the closure is a system event, nothing is attributed to the loser or to Alice.
  const closing = l.events.at(-1);
  assert.deepEqual([closing.kind, closing.actor_id], ['OFFER_SUPERSEDED', null]);
  assert.ok(!l.events.some((e: any) => ['DECLINED_WEB', 'WITHDRAWN_WEB'].includes(e.kind)), 'not recorded as a decline or withdrawal');
  const note = ((await req('/notifications', loserName)).data as any[]).find(n => n.trade_id === loser);
  assert.deepEqual([note.kind, note.message], ['OFFER_SUPERSEDED', 'Offer closed: an item was committed to another agreement']);
  assert.equal((await req('/me', loserName)).data.restriction, null, 'no restriction');
  assert.deepEqual((await req('/traders/' + loserName, 'alice')).data, profileBefore[loserName as 'bob' | 'charlie'], 'public profile unchanged');
  assert.deepEqual(await reserved(req, loserName), [], 'the loser keeps no reservation');
  assert.ok(((await req('/me/inventory', loserName)).data as any[]).find(i => i.id === loserSkin).tradable, 'and their skin stays tradable');

  // The loser can trade again right away, with the same skin, in another offer.
  const again = await req('/trades', loserName, 'POST', { recipientId: 'alice', offeredAssetIds: [loserSkin], requestedAssetIds: ['a-vulcan'] });
  assert.equal(again.status, 201, JSON.stringify(again.data));
  // An offer between the two other players that does not contain the contested skin is untouched.
  assert.equal((await req('/trades/' + unrelated, 'bob')).data.status, winner === toCharlie ? 'SUPERSEDED' : 'SENT',
    'Charlie→Bob holds c-knife and b-redline: it only closes if the Charlie agreement (which reserves c-knife) wins');
}));

test('the same acceptance sent twice at once (double click): one agreement, one reservation set, one event', async () => withApp(async req => {
  const id = await send(req, 'alice', 'bob', ['a-knife'], ['b-gloves']);
  const results = await Promise.all([1, 2].map(() => req(`/trades/${id}/accept`, 'bob', 'POST', { expectedVersion: 1 })));
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  const t = (await req('/trades/' + id, 'bob')).data;
  assert.deepEqual([t.status, t.version], ['AGREED', 2]);
  assert.equal(t.events.filter((e: any) => e.kind === 'AGREEMENT_REACHED').length, 1);
  assert.deepEqual([await reserved(req, 'alice'), await reserved(req, 'bob')], [['a-knife'], ['b-gloves']]);
}));

test('acceptance racing a counter-offer on the same version: exactly one applies and reservations match the outcome', async () => withApp(async req => {
  const id = await send(req, 'alice', 'bob', ['a-knife'], ['b-gloves']);
  const [accept, counter] = await Promise.all([
    req(`/trades/${id}/accept`, 'bob', 'POST', { expectedVersion: 1 }),
    req(`/trades/${id}/revisions`, 'bob', 'POST', { expectedVersion: 1, offeredAssetIds: ['a-knife', 'a-vulcan'], requestedAssetIds: ['b-gloves'] }),
  ]);
  assert.deepEqual([accept.status, counter.status].sort(), [201, 409], JSON.stringify([accept.data, counter.data]));
  const t = (await req('/trades/' + id, 'alice')).data;
  if (accept.status === 201) {
    assert.deepEqual([t.status, t.acceptedRevision, t.revision.number], ['AGREED', 1, 1]);
    assert.deepEqual(await reserved(req, 'alice'), ['a-knife']);
  } else {
    assert.deepEqual([t.status, t.acceptedRevision, t.revision.number], ['COUNTERED', null, 2]);
    assert.deepEqual(await reserved(req, 'alice'), [], 'a counter-offer never leaves a reservation behind');
  }
}));
