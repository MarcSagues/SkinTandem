// Real PostgreSQL only (TEST_DATABASE_URL). Skipped on PGlite: one in-process connection cannot
// show multi-connection races or server-side connection termination.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from 'pg';
import { databaseDown, makeApp } from '../src/app.ts';
import { connectDb } from '../src/db.ts';
import { testConfig, usingRealPostgres } from './db-target.ts';

const skip = usingRealPostgres ? false : 'requires TEST_DATABASE_URL (real PostgreSQL)';
const origin = 'http://127.0.0.1:3000';

function client(url: string) {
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

test('six competing offers on one asset accepted at once over a real connection pool: exactly one agreement', { skip }, async () => {
  const config = await testConfig();
  const { app, close } = await makeApp(config);
  try {
    await app.listen(0, '127.0.0.1');
    const req = client(await app.getUrl() + '/api/v1');
    const offers: Array<[string, string[]]> = [
      ['bob', ['b-gloves']], ['bob', ['b-knife']], ['bob', ['b-redline']],
      ['bob', ['b-gloves', 'b-redline']], ['bob', ['b-knife', 'b-redline']], ['charlie', ['c-knife']],
    ];
    const sent = [];
    for (const [recipientId, requestedAssetIds] of offers) {
      const r = await req('/trades', 'alice', 'POST', { recipientId, offeredAssetIds: ['a-knife'], requestedAssetIds });
      assert.equal(r.status, 201, JSON.stringify(r.data));
      sent.push({ id: r.data.id as string, recipient: recipientId });
    }
    // Sessions first, so the race is only between accept transactions.
    await req('/me', 'bob'); await req('/me', 'charlie');
    const results = await Promise.all(sent.map(t => req('/trades/' + t.id + '/accept', t.recipient, 'POST', { expectedVersion: 1 })));
    const statuses = results.map(r => r.status).sort();
    assert.deepEqual(statuses, [201, 409, 409, 409, 409, 409], JSON.stringify(results.map(r => r.data)));
    const all = await req('/trades', 'alice');
    const byStatus = all.data.reduce((m: Record<string, number>, t: any) => (m[t.status] = (m[t.status] || 0) + 1, m), {});
    assert.deepEqual(byStatus, { AGREED: 1, SUPERSEDED: 5 });
    const admin = new Client({ connectionString: config.databaseUrl });
    await admin.connect();
    try {
      const rows = (await admin.query("SELECT count(*)::int AS n FROM trade_reservations WHERE asset_id='a-knife'")).rows;
      assert.equal(rows[0].n, 1);
    } finally { await admin.end(); }
  } finally { await close(); }
});

test('API survives the server terminating its idle pooled connections and recovers', { skip }, async () => {
  const config = await testConfig({ log: () => {} });
  const { app, close, metrics } = await makeApp(config);
  try {
    await app.listen(0, '127.0.0.1');
    const req = client(await app.getUrl() + '/api/v1');
    assert.equal((await req('/listings', 'alice')).status, 200);
    const dbName = new URL(config.databaseUrl!).pathname.slice(1);
    const admin = new Client({ connectionString: config.databaseUrl });
    await admin.connect();
    let killed = 0;
    try {
      killed = (await admin.query('SELECT count(*) FILTER (WHERE pg_terminate_backend(pid))::int AS n FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()', [dbName])).rows[0].n;
    } finally { await admin.end(); }
    assert(killed > 0, 'expected idle pooled connections to terminate');
    await new Promise(r => setTimeout(r, 200));
    assert.equal((await req('/health/ready')).status, 200);
    assert.equal((await req('/listings', 'alice')).status, 200);
    assert(metrics.value('skintandem_db_idle_client_errors_total') > 0, 'terminated idle clients are counted');
  } finally { await close(); }
});

test('S26-A: losing the database in the middle of a transaction fails that request with 503, not the whole process', { skip }, async () => {
  const config = await testConfig(), db = await connectDb(config), admin = new Client({ connectionString: config.databaseUrl });
  await admin.connect();
  try {
    await assert.rejects(db.transaction(async q => {
      const [me] = await q.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
      await admin.query('SELECT pg_terminate_backend($1)', [me!.pid]); await new Promise(r => setTimeout(r, 100)); // nothing is running: only the 'error' event tells
      await q.query('SELECT 1');
    }), databaseDown);
    assert.equal((await db.query<{ n: number }>('SELECT 1 AS n'))[0]!.n, 1, 'the pool goes on with a new connection');
  } finally { await admin.end(); await db.close(); }
});

test('readiness returns 503 when the database lacks a migration this build expects', { skip }, async () => {
  const config = await testConfig();
  const { app, close } = await makeApp(config);
  try {
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl() + '/api/v1';
    assert.equal((await fetch(url + '/health/ready')).status, 200);
    const admin = new Client({ connectionString: config.databaseUrl });
    await admin.connect();
    try { await admin.query("DELETE FROM schema_migrations WHERE version='007_trading_setup'"); } finally { await admin.end(); }
    const r = await fetch(url + '/health/ready');
    assert.equal(r.status, 503);
    assert.equal((await r.json() as any).error, 'NOT_READY');
    assert.equal((await fetch(url + '/health/live')).status, 200, 'liveness is independent of schema');
  } finally { await close(); }
});

test('two simultaneous resolutions of one report: one decision, one audit row, one notification', { skip }, async () => {
  const config = await testConfig();
  const { app, close } = await makeApp(config);
  try {
    await app.listen(0, '127.0.0.1');
    const req = client(await app.getUrl() + '/api/v1');
    const r = await req('/reports', 'alice', 'POST', { targetKind: 'USER', targetId: 'bob', reason: 'SPAM' });
    assert.equal(r.status, 201);
    await req('/me', 'mod');
    const results = await Promise.all(['ACTIONED', 'DISMISSED', 'ACTIONED', 'DISMISSED'].map(decision =>
      req(`/admin/reports/${r.data.id}/resolve`, 'mod', 'POST', { decision, note: 'Concurrent review ' + decision })));
    assert.deepEqual(results.map(x => x.status).sort(), [201, 409, 409, 409]);
    const admin = new Client({ connectionString: config.databaseUrl });
    await admin.connect();
    try {
      const [{ n: actions }] = (await admin.query('SELECT count(*)::int AS n FROM moderation_actions WHERE report_id=$1', [r.data.id])).rows;
      const [{ n: notes }] = (await admin.query("SELECT count(*)::int AS n FROM notifications WHERE user_id='alice' AND kind='REPORT_REVIEWED'")).rows;
      assert.equal(actions, 1); assert.equal(notes, 1);
    } finally { await admin.end(); }
  } finally { await close(); }
});

test('concurrent restrictions on one trader from two moderators: exactly one active restriction', { skip }, async () => {
  const config = await testConfig();
  const { app, close } = await makeApp(config);
  try {
    await app.listen(0, '127.0.0.1');
    const req = client(await app.getUrl() + '/api/v1');
    await req('/me', 'mod'); await req('/me', 'mod2');
    const results = await Promise.all(['mod', 'mod2', 'mod', 'mod2'].map((m, i) =>
      req('/admin/sanctions', m, 'POST', { userId: 'bob', kind: 'RESTRICTED', days: 2 + i, note: 'Concurrent restriction ' + i })));
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409, 409, 409]);
    assert(results.filter(r => r.status === 409).every(r => r.data.error === 'ALREADY_RESTRICTED'));
    const admin = new Client({ connectionString: config.databaseUrl });
    await admin.connect();
    try {
      const [{ n }] = (await admin.query("SELECT count(*)::int AS n FROM sanctions WHERE user_id='bob' AND kind='RESTRICTED' AND revoked_at IS NULL")).rows;
      assert.equal(n, 1);
    } finally { await admin.end(); }
  } finally { await close(); }
});
