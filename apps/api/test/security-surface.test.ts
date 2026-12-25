// S26-D: the whole API, route by route, so a new route cannot be left open by mistake.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from '../src/app.ts';

const PUBLIC = ['GET /auth/capabilities', 'GET /auth/session', 'GET /auth/steam/callback', 'GET /auth/steam/start', 'GET /extension/watch', 'GET /health/live', 'GET /health/ready', 'GET /public/exchange-rates', 'GET /public/listings', 'GET /public/listings/{id}', 'GET /public/market', 'GET /public/skins', 'GET /public/skins/{slug}', 'GET /public/status',
  'POST /auth/demo', 'POST /auth/logout', 'POST /auth/steam/start', 'POST /extension/disconnect', 'POST /extension/observations', 'POST /public/client-error', 'POST /public/visit'].sort();
const ORIGIN = 'http://localhost:3000';
async function withApi(fn: (url: string, routes: { method: string; path: string }[], as: (actor: string) => Promise<Record<string, string>>) => Promise<void>) {
  const { app, close } = await makeApp({ demo: true, dataDir: 'memory://', log: () => {}, rateLimits: { ip: { limit: 1e6, windowMs: 1000 }, public: { limit: 1e6, windowMs: 1000 }, login: { limit: 1e6, windowMs: 1000 }, report: { limit: 1e6, windowMs: 1000 }, message: { limit: 1e6, windowMs: 1000 }, sync: { limit: 1e6, windowMs: 1000 }, write: { limit: 1e6, windowMs: 1000 }, read: { limit: 1e6, windowMs: 1000 } } });
  try {
    await app.listen(0, '127.0.0.1'); const root = await app.getUrl(), doc = await (await fetch(root + '/docs-json')).json() as { paths: Record<string, Record<string, unknown>> };
    const routes = Object.entries(doc.paths).flatMap(([p, m]) => Object.keys(m).map(k => ({ method: k.toUpperCase(), path: p.replace('/api/v1', '') })));
    await fn(root + '/api/v1', routes, async actor => { const r = await fetch(root + '/api/v1/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN }, body: JSON.stringify({ actor }) }), d = await r.json() as { csrfToken: string }; return { cookie: r.headers.get('set-cookie')!.split(';')[0]!, 'x-csrf-token': d.csrfToken, origin: ORIGIN, 'content-type': 'application/json' }; });
  } finally { await close(); }
}
const call = (url: string, r: { method: string; path: string }, headers: Record<string, string>, id = 'nobody-here', body: unknown = {}) => fetch(url + r.path.replace(/\{\w+\}/g, encodeURIComponent(id)), { method: r.method, headers, redirect: 'manual', ...(r.method === 'GET' ? {} : { body: JSON.stringify(body) }) });

test('every route needs a session except a short, written list', () => withApi(async (url, routes) => {
  assert.ok(routes.length > 70, String(routes.length));
  const open: string[] = [];
  for (const r of routes) { const s = (await call(url, r, { origin: ORIGIN, 'content-type': 'application/json' })).status; if (s !== 401 || PUBLIC.includes(`${r.method} ${r.path}`)) open.push(`${r.method} ${r.path}`); }
  assert.deepEqual(open.sort(), PUBLIC);
}));

test('a normal account gets 403 on every moderation route', () => withApi(async (url, routes, as) => {
  const alice = await as('alice'), admin = routes.filter(r => r.path.startsWith('/admin'));
  assert.ok(admin.length >= 8);
  const body = { decision: 'ACTIONED', note: 'x', userId: 'bob', kind: 'WARNING' };
  for (const r of admin) { const s = (await call(url, r, alice, 'x', body)).status; assert.ok(s === 403 || s === 422, `${r.method} ${r.path} ${s}`); }
}));

test('writes without the token, or from another site, are refused', () => withApi(async (url, routes, as) => {
  const alice = await as('alice');
  for (const r of routes.filter(r => r.method !== 'GET' && !PUBLIC.includes(`${r.method} ${r.path}`))) {
    const { 'x-csrf-token': _, ...noToken } = alice;
    assert.equal((await call(url, r, noToken)).status, 403, `${r.method} ${r.path} without token`);
    assert.equal((await call(url, r, { ...alice, origin: 'https://evil.test' })).status, 403, `${r.method} ${r.path} from another site`);
  }
}));

test('hostile values never cause a server error', () => withApi(async (url, routes, as) => {
  const alice = await as('alice'), bad = ["' OR 1=1 --", '../../etc/passwd', '<img src=x onerror=alert(1)>', '%00', 'a'.repeat(5000), '{"$gt":""}', '__proto__', '-1', '9'.repeat(400)];
  for (const r of routes) for (const v of bad) {
    const s = (await call(url, r, alice, v, { title: v, q: v, note: v, body: v, assetIds: [v], recipientId: v, expectedVersion: v, __proto__: { admin: true } })).status;
    assert.ok(s < 500 || r.path.startsWith('/auth/steam'), `${r.method} ${r.path} with ${v.slice(0, 20)}: ${s}`);
    if (r.path === '/auth/logout' || r.path === '/auth/logout-all') Object.assign(alice, await as('alice'));
  }
}));

test("someone else's trade: reading and writing answer the same as a trade that does not exist", () => withApi(async (url, routes, as) => {
  const [alice, charlie] = [await as('alice'), await as('charlie')];
  const t = await (await fetch(url + '/trades', { method: 'POST', headers: alice, body: JSON.stringify({ recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] }) })).json() as { id: string };
  const body = { expectedVersion: 1, body: 'hi', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'], offerId: '123', reason: 'OTHER', note: 'x', confirmedNoOpenOffer: true };
  for (const r of routes.filter(r => r.path.startsWith('/trades/{id}'))) {
    const mine = await call(url, r, charlie, t.id, body), none = await call(url, r, charlie, 'no-such-trade', body);
    assert.ok([403, 404, 422].includes(mine.status), `${r.method} ${r.path} ${mine.status}`); assert.equal(mine.status, none.status, `${r.method} ${r.path} tells that it exists`);
  }
}));
