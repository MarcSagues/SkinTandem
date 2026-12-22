// S20-B: blocking a trader hides both from each other and stops offers and messages, without saying who did it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from '../src/app.ts';
import { testConfig } from './db-target.ts';
const origin = 'http://127.0.0.1:3000';

test('a block hides listings, requests and matches, closes open offers and keeps agreements', async () => {
  const { app, close } = await makeApp(await testConfig());
  try {
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl() + '/api/v1', sessions = new Map<string, Record<string, string>>();
    const req = async (path: string, actor: string, method = 'GET', body?: unknown) => {
      if (!sessions.has(actor)) {
        const r = await fetch(url + '/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ actor }) });
        sessions.set(actor, { cookie: r.headers.get('set-cookie')!.split(';')[0]!, 'x-csrf-token': (await r.json() as { csrfToken: string }).csrfToken, origin, 'content-type': 'application/json' });
      }
      const res = await fetch(url + path, { method, headers: sessions.get(actor)!, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: res.status, data: await res.json() as any };
    };
    const offer = { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] };
    const owners = async (who: string) => new Set((await req('/market', who)).data.items.map((x: any) => x.owner_id));
    assert.ok((await owners('alice')).has('bob'));
    const open = await req('/trades', 'alice', 'POST', offer);
    assert.equal(open.status, 201);

    assert.equal((await req('/me/blocks/bob', 'bob', 'PUT')).status, 422);
    assert.equal((await req('/me/blocks/nobody', 'bob', 'PUT')).status, 404);
    assert.deepEqual((await req('/me/blocks/alice', 'bob', 'PUT')).data, { blocked: true, closedOffers: 1 });
    assert.equal((await req('/me/blocks/alice', 'bob', 'PUT')).data.closedOffers, 0, 'blocking twice is harmless');

    assert.ok(!(await owners('alice')).has('bob') && !(await owners('bob')).has('alice'), 'hidden in both directions');
    assert.equal((await req('/requests/community', 'alice')).data.filter((r: any) => r.owner_id === 'bob').length, 0);
    const wanted = await req('/requests', 'alice', 'POST', { target: { kind: 'any' }, offeredAssetIds: [] });
    assert.ok((await req(`/requests/${wanted.data.id}/matches`, 'alice')).data.matches.every((x: any) => x.owner_id !== 'bob'));

    assert.equal((await req('/trades/' + open.data.id, 'alice')).data.status, 'EXPIRED');
    const blocked = await req('/trades', 'alice', 'POST', offer);
    assert.deepEqual([blocked.status, blocked.data.error], [409, 'COUNTERPARTY_RESTRICTED'], 'the blocked trader is not told about the block');
    assert.equal((await req('/trades/' + open.data.id + '/messages', 'alice', 'POST', { body: 'hello' })).status, 409);
    assert.equal((await req('/trades', 'bob', 'POST', { recipientId: 'alice', offeredAssetIds: ['b-gloves'], requestedAssetIds: ['a-knife'] })).data.error, 'TRADER_BLOCKED');
    assert.equal((await req('/traders/alice', 'bob')).data.blocked_by_me, true);
    assert.equal((await req('/traders/bob', 'alice')).data.blocked_by_me, false);
    assert.ok(!JSON.stringify((await req('/notifications', 'alice')).data).toLowerCase().includes('block'));

    assert.deepEqual((await req('/me/blocks', 'bob')).data.map((x: any) => x.id), ['alice']);
    await req('/me/blocks/alice', 'alice', 'DELETE');
    assert.equal((await req('/me/blocks', 'bob')).data.length, 1, 'only the person who blocked can lift it');
    await req('/me/blocks/alice', 'bob', 'DELETE');
    const again = await req('/trades', 'alice', 'POST', offer);
    assert.equal(again.status, 201);
    assert.equal((await req(`/trades/${again.data.id}/accept`, 'bob', 'POST', { expectedVersion: 1 })).status, 201);
    assert.equal((await req('/me/blocks/alice', 'bob', 'PUT')).data.closedOffers, 0);
    assert.equal((await req('/trades/' + again.data.id, 'bob')).data.status, 'AGREED', 'an agreement is not broken by a block');
  } finally { await close(); }
});
