import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from '../src/app.ts';
import { RateLimiter, DEFAULT_RATE_POLICY, type Policy } from '../src/rate-limit.ts';
import { testConfig } from './db-target.ts';

const origin = 'http://127.0.0.1:3000';

test('fixed window: limit, Retry-After seconds, reset, independent buckets and keys', () => {
  let now = 0;
  const limiter = new RateLimiter({ ...DEFAULT_RATE_POLICY, message: { limit: 2, windowMs: 10_000 } }, () => now);
  assert.equal(limiter.hit('message', 'alice'), 0);
  assert.equal(limiter.hit('message', 'alice'), 0);
  assert.equal(limiter.hit('message', 'alice'), 10);
  now = 4_100;
  assert.equal(limiter.hit('message', 'alice'), 6);
  assert.equal(limiter.hit('message', 'bob'), 0, 'other actor unaffected');
  assert.equal(limiter.hit('write', 'alice'), 0, 'other bucket unaffected');
  now = 10_000;
  assert.equal(limiter.hit('message', 'alice'), 0, 'window resets');
});

test('memory stays bounded under many distinct keys', () => {
  let now = 0;
  const limiter = new RateLimiter(DEFAULT_RATE_POLICY, () => now, 100);
  for (let i = 0; i < 1_000; i++) limiter.hit('ip', 'addr-' + i);
  assert(limiter.size <= 100);
  now = 120_000;
  limiter.hit('ip', 'late');
  assert(limiter.size <= 100);
});

async function withApp(rateLimits: Partial<Policy>, fn: (url: string) => Promise<void>, trustProxy?: string) {
  const { app, close } = await makeApp(await testConfig({ rateLimits, trustProxy }));
  try { await app.listen(0, '127.0.0.1'); await fn(await app.getUrl() + '/api/v1'); } finally { await close(); }
}
const json = (body: unknown, extra: Record<string, string> = {}) => ({ 'content-type': 'application/json', origin, ...extra, body: JSON.stringify(body) });
async function login(url: string, actor: string) {
  const { body, ...headers } = json({ actor });
  const r = await fetch(url + '/auth/demo', { method: 'POST', headers, body });
  return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '', data: await r.json() as any, retryAfter: r.headers.get('retry-after') };
}

test('HTTP: login is capped per address with a stable 429 and Retry-After; health probes are exempt', async () => {
  await withApp({ login: { limit: 3, windowMs: 60_000 } }, async url => {
    for (let i = 0; i < 3; i++) assert.equal((await login(url, 'alice')).status, 200);
    const blocked = await login(url, 'bob');
    assert.equal(blocked.status, 429);
    assert.equal(blocked.data.error, 'RATE_LIMITED');
    assert.match(blocked.retryAfter ?? '', /^\d+$/);
    assert.equal(blocked.cookie, '', 'no session is issued when limited');
    for (let i = 0; i < 5; i++) assert.equal((await fetch(url + '/health/ready')).status, 200);
  });
});

test('HTTP: address cap applies before authentication, so unauthenticated floods stop at 429', async () => {
  await withApp({ ip: { limit: 5, windowMs: 60_000 } }, async url => {
    const statuses = [];
    for (let i = 0; i < 7; i++) statuses.push((await fetch(url + '/me', { headers: { origin } })).status);
    assert.deepEqual(statuses, [401, 401, 401, 401, 401, 429, 429]);
  });
});

test('HTTP: chat messages are capped per actor without affecting the other participant; offers are not', async () => {
  await withApp({ message: { limit: 2, windowMs: 60_000 } }, async url => {
    const alice = await login(url, 'alice'), bob = await login(url, 'bob');
    const as = (s: typeof alice) => ({ 'content-type': 'application/json', origin, cookie: s.cookie, 'x-csrf-token': s.data.csrfToken });
    const post = (s: typeof alice, path: string, body: unknown) => fetch(url + path, { method: 'POST', headers: as(s), body: JSON.stringify(body) });
    const trade = await post(alice, '/trades', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] });
    assert.equal(trade.status, 201);
    const id = (await trade.json() as any).id;
    const second = await post(alice, '/trades', { recipientId: 'charlie', offeredAssetIds: ['a-knife'], requestedAssetIds: ['c-knife'] });
    assert.equal(second.status, 201);
    for (let i = 0; i < 40; i++) assert.notEqual((await post(alice, `/trades/${id}/received`, {})).status, 429);
    assert.equal((await post(alice, `/trades/${id}/messages`, { body: 'hola' })).status, 201);
    assert.equal((await post(alice, `/trades/${id}/messages`, { body: 'hola 2' })).status, 201);
    const limited = await post(alice, `/trades/${id}/messages`, { body: 'hola 3' });
    assert.equal(limited.status, 429);
    assert(limited.headers.get('retry-after'));
    assert.equal((await post(bob, `/trades/${id}/messages`, { body: 'respuesta' })).status, 201, 'counterparty not blocked');
    const msgs = await (await fetch(url + `/trades/${id}/messages`, { headers: as(bob) })).json() as any[];
    assert.deepEqual(msgs.map(m => m.body), ['hola', 'hola 2', 'respuesta'], 'limited message was not stored');
  });
});

test('HTTP: oversized and malformed JSON bodies get 4xx, never 500', async () => {
  await withApp({}, async url => {
    const alice = await login(url, 'alice');
    const r = await fetch(url + '/requests', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin, cookie: alice.cookie, 'x-csrf-token': alice.data.csrfToken },
      body: JSON.stringify({ target: { kind: 'any' }, offeredAssetIds: ['a-knife'], pad: 'x'.repeat(100_000) }),
    });
    assert.equal(r.status, 413);
    const text = await r.text();
    assert.doesNotMatch(text, /at \w+ \(|node_modules|<pre>/, 'no stack trace or HTML error page');
    assert.equal(JSON.parse(text).error, 'PAYLOAD_TOO_LARGE');
    const bad = await fetch(url + '/requests', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin, cookie: alice.cookie, 'x-csrf-token': alice.data.csrfToken },
      body: '{"target":',
    });
    assert.equal(bad.status, 400);
    const badBody = await bad.text();
    assert.doesNotMatch(badBody, /at \w+ \(|node_modules/, 'malformed JSON is a 400 without internals');
  });
});

test('behind a trusted proxy, limits apply per real client (X-Forwarded-For); without trust the header is ignored', async () => {
  const hit = (url: string, client: string) => fetch(url + '/me', { headers: { origin, 'x-forwarded-for': client } }).then(r => r.status);
  await withApp({ ip: { limit: 2, windowMs: 60_000 } }, async url => {
    assert.deepEqual([await hit(url, '203.0.113.1'), await hit(url, '203.0.113.1'), await hit(url, '203.0.113.1')], [401, 401, 429]);
    assert.equal(await hit(url, '203.0.113.2'), 401, 'another client behind the same proxy is not blocked');
  }, 'loopback');
  await withApp({ ip: { limit: 2, windowMs: 60_000 } }, async url => {
    assert.deepEqual([await hit(url, '203.0.113.1'), await hit(url, '203.0.113.2'), await hit(url, '203.0.113.3')], [401, 401, 429], 'spoofed headers do not reset the limit');
  });
});
