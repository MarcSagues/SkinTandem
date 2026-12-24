// S26-B: measuring the launch without storing who visits, and saying when something fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate, type Database } from '../src/db.ts';
import { cleanError, LaunchMetrics } from '../src/launch-metrics.ts';
import { Monitor } from '../src/monitor.ts';
import { createMetrics } from '../src/observability.ts';
import { testConfig } from './db-target.ts';
import { makeApp } from '../src/app.ts';

const UA = 'Mozilla/5.0 (X11; Linux) Firefox/140';
async function open(fn: (db: Database) => Promise<void>) { const config = await testConfig(), db = await connectDb(config); try { await migrate(db, config); await fn(db); } finally { await db.close(); } }

test('a visitor counts once a day, robots never, and no address is stored', () => open(async db => {
  let now = Date.parse('2027-01-12T10:00:00Z'); const m = new LaunchMetrics(db, () => now);
  assert.deepEqual([await m.visit('1.2.3.4', UA, 'x'), await m.visit('1.2.3.4', UA, 'reddit'), await m.visit('1.2.3.5', UA, 'x'), await m.visit('1.2.3.6', 'Googlebot/2.1', 'x'), await m.visit('1.2.3.7', UA, '<script>')], [true, false, true, false, true]);
  now += 86_400_000; assert.equal(await m.visit('1.2.3.4', UA, 'discord'), true);
  const rows = await db.query("SELECT to_char(day,'YYYY-MM-DD') AS d,source,visitors FROM daily_visits ORDER BY 1,2");
  assert.deepEqual(rows.map(r => Object.values(r).join()), ['2027-01-12,direct,1', '2027-01-12,x,2', '2027-01-13,discord,1']);
  for (let i = 0; i < 60; i++) await m.visit('9.9.9.' + i, UA, 'invented-' + i);
  assert.ok((await db.query("SELECT 1 FROM daily_visits WHERE day='2027-01-13'")).length <= 41, 'invented sources share one row');
}));

test('activity, sign-ups and conversion by day and source; only moderators see them', () => open(async db => {
  const m = new LaunchMetrics(db); m.seen('alice'); m.seen('alice'); m.seen('bob'); m.seen('nobody'); await new Promise(r => setTimeout(r, 100));
  await db.query("UPDATE users SET arrived_from='x.launch' WHERE id='alice'"); await m.visit('1.1.1.1', UA, 'x.launch');
  const o = await m.overview(), today = o.days.at(-1) as Record<string, number>;
  assert.equal(o.days.length, 30); assert.equal(today.active, 2); assert.equal(today.visitors, 1); assert.ok(Number(today.signups) >= 3);
  assert.deepEqual((o.sources as { source: string }[]).find(s => s.source === 'x.launch'), { source: 'x.launch', visitors: 1, signups: 1 });
}));

test('HTTP: anybody reports a visit or an error; figures need a moderator; the public status has none', async () => {
  const lines: string[] = [], { app, close } = await makeApp({ demo: true, dataDir: 'memory://', log: e => lines.push(JSON.stringify(e)) });
  try {
    await app.listen(0, '127.0.0.1'); const url = await app.getUrl() + '/api/v1', post = (p: string, body: unknown) => fetch(url + p, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': UA }, body: JSON.stringify(body) });
    assert.equal((await post('/public/visit', { source: 'x' })).status, 200); assert.equal((await post('/public/visit', { source: 'x', user: 1 })).status, 422);
    assert.equal((await post('/public/client-error', { kind: 'error', message: 'TypeError: x of 76561198000000001 at https://a.test/?token=secret', screen: 'market' })).status, 200);
    const logged = lines.find(l => l.includes('client_error'))!; assert.match(logged, /TypeError/); assert.doesNotMatch(logged, /7656|secret/);
    assert.deepEqual(await (await fetch(url + '/public/status')).json(), { status: 'ok', problems: [] });
    assert.equal((await fetch(url + '/admin/launch')).status, 401);
    const as = async (actor: string) => { const r = await fetch(url + '/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' }, body: JSON.stringify({ actor }) }), d = await r.json() as { csrfToken: string }; return fetch(url + '/admin/launch', { headers: { cookie: r.headers.get('set-cookie')!.split(';')[0]!, 'x-csrf-token': d.csrfToken } }); };
    assert.equal((await as('alice')).status, 403); assert.equal((await as('mod')).status, 200);
  } finally { await close(); }
});

test('cleanError removes what could belong to someone', () => { assert.equal(cleanError('Bad id 5b3f0c1e-aaaa-bbbb-cccc-123456789012 at /trades?x=1'), 'Bad id * at /trades?*'); });

test('an alert after two bad minutes, one reminder every six hours, and one message when it is over', () => open(async db => {
  await db.query("INSERT INTO pricing_refresh(provider,last_attempt_at,last_success_at,last_result,next_attempt_at) VALUES('skinport',now(),now()-interval '5 hours','UNAVAILABLE',now())");
  let now = Date.now(); const sent: string[] = [], m = new Monitor(db, createMetrics(), { webhook: 'https://hook.test/x', site: 'https://s.test', memoryMb: () => 200 }, (async (_u: string, i: RequestInit) => { sent.push(JSON.parse(String(i.body)).content); return new Response(); }) as never, () => now, async () => ({ bavail: 50, blocks: 100 }));
  await m.round(); assert.equal(sent.length, 0); assert.equal(m.publicStatus().status, 'ok');
  now += 60_000; await m.round(); assert.match(sent[0]!, /precios.*hace 300 min/); assert.deepEqual(m.publicStatus(), { status: 'degraded', problems: ['prices'] });
  now += 60_000; await m.round(); assert.equal(sent.length, 1); now += 6 * 3_600_000; await m.round(); assert.equal(sent.length, 2);
  await db.query('UPDATE pricing_refresh SET last_success_at=now()'); now += 60_000; await m.round(); assert.match(sent[2]!, /Resuelto/); assert.equal(m.publicStatus().status, 'ok');
  assert.ok((await db.query("SELECT 1 FROM notifications n JOIN staff_roles s ON s.user_id=n.user_id WHERE n.kind='OPS_ALERT'")).length >= 3);
}));

test('Steam failing, a full disk and the database down are told too', () => open(async db => {
  const down = { ...db, query: async () => { throw Error('down'); } } as unknown as Database, sent: string[] = [];
  const m = new Monitor(down, createMetrics(), { webhook: 'https://hook.test/x', site: '', memoryMb: () => 200 }, (async (_u: string, i: RequestInit) => { sent.push(JSON.parse(String(i.body)).content); return new Response(); }) as never, undefined, async () => ({ bavail: 5, blocks: 100 }));
  for (let i = 0; i < 8; i++) m.steamRead(false);
  await m.round(); await m.round(); assert.equal(sent.length, 3); assert.match(sent.join(), /Steam/); assert.match(sent.join(), /disco/); assert.match(sent.join(), /base de datos/);
  assert.throws(() => new Monitor(db, createMetrics(), { webhook: 'http://plain.test', site: '' }));
}));
