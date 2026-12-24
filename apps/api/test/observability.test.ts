import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from '../src/app.ts';
import { Metrics } from '../src/observability.ts';
import type { LogEntry } from '../src/observability.ts';
import type { Policy } from '../src/rate-limit.ts';
import { testConfig } from './db-target.ts';

const origin = 'http://127.0.0.1:3000';
const TOKEN = 'metrics-token-for-tests-0123456789';

async function withApp(extra: { metricsToken?: string; rateLimits?: Partial<Policy> }, fn: (url: string, logs: LogEntry[]) => Promise<void>) {
  const logs: LogEntry[] = [];
  const { app, close } = await makeApp(await testConfig({ ...extra, log: e => logs.push(e) }));
  try { await app.listen(0, '127.0.0.1'); await fn(await app.getUrl(), logs); } finally { await close(); }
}
async function login(base: string, actor: string) {
  const r = await fetch(base + '/api/v1/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ actor }) });
  const d = await r.json() as { csrfToken: string };
  return { cookie: r.headers.get('set-cookie')!.split(';')[0]!, csrf: d.csrfToken };
}
const authed = (s: { cookie: string; csrf: string }) => ({ 'content-type': 'application/json', origin, cookie: s.cookie, 'x-csrf-token': s.csrf });

test('registry renders valid Prometheus text with escaped labels and cumulative buckets', () => {
  const m = new Metrics().counter('c_total', 'help').histogram('h_seconds', 'help');
  m.inc('c_total', { route: 'a"b\\c' }); m.inc('c_total', { route: 'a"b\\c' }, 2);
  m.observe('h_seconds', { route: '/x' }, 0.02); m.observe('h_seconds', { route: '/x' }, 3);
  const text = m.render();
  assert.match(text, /c_total\{route="a\\"b\\\\c"\} 3/);
  assert.match(text, /h_seconds_bucket\{route="\/x",le="0\.025"\} 1/);
  assert.match(text, /h_seconds_bucket\{route="\/x",le="5"\} 2/);
  assert.match(text, /h_seconds_bucket\{route="\/x",le="\+Inf"\} 2/);
  assert.match(text, /h_seconds_count\{route="\/x"\} 2/);
});

test('request IDs: generated, echoed when well-formed, replaced when not', async () => withApp({}, async base => {
  const gen = await fetch(base + '/api/v1/health/live');
  assert.match(gen.headers.get('x-request-id') ?? '', /^[0-9a-f-]{36}$/);
  assert.deepEqual(await gen.json(),{status:'ok',mode:'local-demo'});
  const kept = await fetch(base + '/api/v1/health/live', { headers: { 'x-request-id': 'edge-req-12345678' } });
  assert.equal(kept.headers.get('x-request-id'), 'edge-req-12345678');
  const bad = await fetch(base + '/api/v1/health/live', { headers: { 'x-request-id': '<script>alert(1)</script>' } });
  assert.notEqual(bad.headers.get('x-request-id'), '<script>alert(1)</script>');
  assert.match(bad.headers.get('x-request-id') ?? '', /^[0-9a-f-]{36}$/);
}));

test('access logs: one JSON entry per request with route templates; no tokens, IDs, query strings or bodies', async () => withApp({}, async (base, logs) => {
  const alice = await login(base, 'alice');
  const trade = await (await fetch(base + '/api/v1/trades', { method: 'POST', headers: authed(alice), body: JSON.stringify({ recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] }) })).json() as { id: string };
  await fetch(base + `/api/v1/trades/${trade.id}`, { headers: authed(alice) });
  await fetch(base + `/api/v1/trades/${trade.id}/messages`, { method: 'POST', headers: authed(alice), body: JSON.stringify({ body: 'my steam password is hunter2' }) });
  await fetch(base + '/wp-admin/install.php?token=leaked-secret');
  const routes = logs.filter(l => l.msg === 'request').map(l => l.route);
  assert(routes.includes('/api/v1/trades/:id'));
  assert(routes.includes('/api/v1/trades/:id/messages'));
  assert(routes.includes('unmatched'));
  const all = JSON.stringify(logs);
  for (const secret of [alice.cookie.split('=')[1]!, alice.csrf, trade.id, 'hunter2', 'leaked-secret', 'wp-admin', 'alice', '127.0.0.1'])
    assert(!all.includes(secret), `log must not contain ${secret}`);
  for (const l of logs.filter(l => l.msg === 'request')) {
    assert.equal(typeof l.requestId, 'string'); assert.equal(typeof l.ms, 'number'); assert.equal(typeof l.status, 'number');
  }
}));

test('/metrics: disabled without a token, Bearer-protected, bounded labels, aggregated business gauges without identities', async () => {
  await withApp({}, async base => assert.equal((await fetch(base + '/metrics')).status, 404));
  await withApp({ metricsToken: 'short' }, async base => assert.equal((await fetch(base + '/metrics', { headers: { authorization: 'Bearer short' } })).status, 404, 'weak tokens disable the endpoint'));
  await withApp({ metricsToken: TOKEN, rateLimits: { login: { limit: 2, windowMs: 60_000 } } }, async base => {
    assert.equal((await fetch(base + '/metrics')).status, 401);
    assert.equal((await fetch(base + '/metrics', { headers: { authorization: 'Bearer ' + TOKEN + 'x' } })).status, 401);
    const alice = await login(base, 'alice');
    await login(base, 'bob');
    assert.equal((await fetch(base + '/api/v1/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: '{"actor":"charlie"}' })).status, 429);
    const trade = await (await fetch(base + '/api/v1/trades', { method: 'POST', headers: authed(alice), body: JSON.stringify({ recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] }) })).json() as { id: string };
    await fetch(base + `/api/v1/trades/${trade.id}`, { headers: authed(alice) });
    await fetch(base + '/api/v1/reports', { method: 'POST', headers: authed(alice), body: JSON.stringify({ targetKind: 'USER', targetId: 'bob', reason: 'SPAM' }) });
    for (let i = 0; i < 20; i++) await fetch(base + `/random-${i}`);

    const res = await fetch(base + '/metrics', { headers: { authorization: 'Bearer ' + TOKEN } });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /text\/plain/);
    const text = await res.text();
    assert.match(text, /skintandem_http_requests_total\{method="GET",route="\/api\/v1\/trades\/:id",status="200"\} 1/);
    assert.match(text, /skintandem_http_requests_total\{method="GET",route="unmatched",status="404"\} 20/, 'unknown paths collapse into one series');
    assert.match(text, /skintandem_rate_limited_total\{bucket="login"\} 1/);
    assert.match(text, /skintandem_trades\{status="SENT",steam_verification="NONE"\} 1/);
    assert.match(text, /skintandem_moderation_open\{kind="reports"\} 1/);
    assert.match(text, /skintandem_active_listings 4/);
    for (const identity of [trade.id, 'alice', 'bob', 'Karambit', 'random-'])
      assert(!text.includes(identity), `metrics must not contain ${identity}`);
  });
});

test('readiness reports the schema version this build expects', async () => withApp({}, async base => {
  const r = await (await fetch(base + '/api/v1/health/ready')).json() as { status: string; schema: string };
  assert.deepEqual(r, { status: 'ready', schema: '031_push_and_penalty_records', steamVerification: false });
}));
