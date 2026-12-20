import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from '../src/app.ts';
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

test('reports: participant-only message reports, no self-reports, one open report, moderator-only queue', async () => withApi(async req => {
  assert.equal((await req('/me', 'mod')).data.is_moderator, true);
  assert.equal((await req('/me', 'alice')).data.is_moderator, false);
  const trade = await req('/trades', 'alice', 'POST', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] });
  const tradeId = trade.data.id;
  const phishing = await req(`/trades/${tradeId}/messages`, 'bob', 'POST', { body: 'log in at steamcommunlty-trade.example to confirm' });
  const own = await req(`/trades/${tradeId}/messages`, 'alice', 'POST', { body: 'no thanks' });

  const report = { targetKind: 'MESSAGE', targetId: phishing.data.id, reason: 'PHISHING_LINK' };
  const created = await req('/reports', 'alice', 'POST', report);
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.equal(created.data.status, 'OPEN');
  assert.equal((await req('/reports', 'alice', 'POST', report)).data.error, 'REPORT_ALREADY_OPEN');
  assert.equal((await req('/reports', 'charlie', 'POST', report)).status, 404, 'outsider cannot see the message exists');
  assert.equal((await req('/reports', 'alice', 'POST', { targetKind: 'MESSAGE', targetId: own.data.id, reason: 'SPAM' })).data.error, 'CANNOT_REPORT_SELF');
  assert.equal((await req('/reports', 'alice', 'POST', { targetKind: 'USER', targetId: 'alice', reason: 'SPAM' })).status, 422);
  assert.equal((await req('/reports', 'alice', 'POST', { targetKind: 'USER', targetId: 'bob', reason: 'OTHER' })).status, 422, 'OTHER needs a note');
  assert.equal((await req('/reports', 'alice', 'POST', { targetKind: 'USER', targetId: 'nobody', reason: 'SPAM' })).status, 404);
  const listings = await req('/listings', 'charlie');
  const bobListing = listings.data.find((l: any) => l.owner_id === 'bob').listing_id;
  assert.equal((await req('/reports', 'charlie', 'POST', { targetKind: 'LISTING', targetId: bobListing, reason: 'MISLEADING_LISTING', note: 'Float does not match' })).status, 201);
  assert.equal((await req('/admin/queue', 'alice')).data.error, 'MODERATOR_REQUIRED');

  const queue = await req('/admin/queue', 'mod');
  assert.equal(queue.status, 200);
  assert.equal(queue.data.reports.length, 2);
  const msgReport = queue.data.reports.find((r: any) => r.target_kind === 'MESSAGE');
  assert.equal(msgReport.subject_user_id, 'bob');
  assert.match(msgReport.message_body, /steamcommunlty/);
  assert.equal(msgReport.canResolve, true);
  const mine = await req('/me/reports', 'alice');
  assert.deepEqual(mine.data.map((r: any) => r.status), ['OPEN']);
  assert.equal('subject_user_id' in mine.data[0], false);
}));

test('moderator hides a reported message, closes all open reports on it once, and the reporter only learns the outcome', async () => withApi(async req => {
  const tradeId = (await req('/trades', 'alice', 'POST', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] })).data.id;
  const msg = await req(`/trades/${tradeId}/messages`, 'bob', 'POST', { body: 'send your API key' });
  const reportId = (await req('/reports', 'alice', 'POST', { targetKind: 'MESSAGE', targetId: msg.data.id, reason: 'SCAM_ATTEMPT' })).data.id;
  const userReport = (await req('/reports', 'alice', 'POST', { targetKind: 'USER', targetId: 'bob', reason: 'SCAM_ATTEMPT' })).data.id;

  assert.equal((await req(`/admin/reports/${reportId}/resolve`, 'bob', 'POST', { decision: 'DISMISSED', note: 'mine' })).status, 403);
  assert.equal((await req(`/admin/reports/${userReport}/resolve`, 'mod', 'POST', { decision: 'ACTIONED', note: 'x', hideMessage: true })).data.error, 'INVALID_ACTION');
  assert.equal((await req(`/admin/reports/${reportId}/resolve`, 'mod', 'POST', { decision: 'DISMISSED', note: 'x', hideMessage: true })).status, 422);
  const resolved = await req(`/admin/reports/${reportId}/resolve`, 'mod', 'POST', { decision: 'ACTIONED', note: 'Asked for credentials', hideMessage: true });
  assert.equal(resolved.status, 201, JSON.stringify(resolved.data));
  assert.deepEqual(resolved.data, { id: reportId, status: 'ACTIONED', resolvedReports: 1, messageHidden: true });
  assert.equal((await req(`/admin/reports/${reportId}/resolve`, 'mod', 'POST', { decision: 'DISMISSED', note: 'again' })).data.error, 'ALREADY_RESOLVED');

  for (const viewer of ['alice', 'bob']) {
    const msgs = (await req(`/trades/${tradeId}/messages`, viewer)).data;
    assert.deepEqual(msgs.map((m: any) => [m.body, m.hidden]), [[null, true]], 'hidden for both participants');
  }
  const notes = (await req('/notifications', 'alice')).data.filter((n: any) => n.kind === 'REPORT_REVIEWED');
  assert.equal(notes.length, 1);
  assert.doesNotMatch(notes[0].message, /credentials/, 'moderator note not shown to the reporter');
  assert.equal((await req('/notifications', 'bob')).data.some((n: any) => /report/i.test(n.message)), false, 'reported user not told who reported');
  const mine = (await req('/me/reports', 'alice')).data;
  assert.deepEqual(mine.map((r: any) => r.status).sort(), ['ACTIONED', 'OPEN']);
}));

test('disputes: only after agreement, participants only, never change trade state, closed with audit by an uninvolved moderator', async () => withApi(async req => {
  const trade = await req('/trades', 'alice', 'POST', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] });
  const tradeId = trade.data.id;
  const dispute = { reason: 'ITEMS_NOT_RECEIVED', note: 'I sent the Karambit, nothing came back' };
  assert.equal((await req(`/trades/${tradeId}/disputes`, 'alice', 'POST', dispute)).data.error, 'DISPUTE_NOT_AVAILABLE');
  assert.equal((await req(`/trades/${tradeId}/accept`, 'bob', 'POST', { expectedVersion: 1 })).status, 201);
  assert.equal((await req(`/trades/${tradeId}/disputes`, 'charlie', 'POST', dispute)).status, 404);
  assert.equal((await req(`/trades/${tradeId}/disputes`, 'alice', 'POST', { reason: 'ITEMS_NOT_RECEIVED' })).status, 422, 'note required');
  const opened = await req(`/trades/${tradeId}/disputes`, 'alice', 'POST', dispute);
  assert.equal(opened.status, 201, JSON.stringify(opened.data));
  assert.equal((await req(`/trades/${tradeId}/disputes`, 'alice', 'POST', dispute)).data.error, 'DISPUTE_ALREADY_OPEN');
  assert.equal((await req(`/trades/${tradeId}`, 'alice')).data.status, 'AGREED', 'trade state unchanged');
  assert((await req('/notifications', 'bob')).data.some((n: any) => n.kind === 'DISPUTE_OPENED' && n.trade_id === tradeId));
  assert.equal((await req(`/trades/${tradeId}/disputes`, 'charlie')).status, 404);
  assert.equal((await req(`/trades/${tradeId}/disputes`, 'bob')).data.length, 1);

  assert.equal((await req(`/admin/disputes/${opened.data.id}`, 'alice')).status, 403);
  const caseFile = await req(`/admin/disputes/${opened.data.id}`, 'mod');
  assert.equal(caseFile.status, 200);
  assert.deepEqual(caseFile.data.items.map((i: any) => i.asset_id).sort(), ['a-knife', 'b-gloves']);
  assert.equal(caseFile.data.canResolve, true);

  const closed = await req(`/admin/disputes/${opened.data.id}/resolve`, 'mod', 'POST', { decision: 'RESOLVED', note: 'Both confirmed the items arrived late.' });
  assert.equal(closed.status, 201, JSON.stringify(closed.data));
  assert.equal(closed.data.tradeStatus, 'AGREED');
  assert.equal((await req(`/trades/${tradeId}`, 'bob')).data.status, 'AGREED', 'resolution does not alter the trade');
  for (const u of ['alice', 'bob']) assert((await req('/notifications', u)).data.some((n: any) => n.kind === 'DISPUTE_CLOSED' && /arrived late/.test(n.message)));
  const after = await req(`/admin/disputes/${opened.data.id}`, 'mod');
  assert.deepEqual(after.data.actions.map((a: any) => a.action), ['DISPUTE_RESOLVED']);
  assert.equal((await req(`/admin/disputes/${opened.data.id}/resolve`, 'mod', 'POST', { decision: 'DISMISSED', note: 'x' })).status, 409);
  assert.equal((await req(`/trades/${tradeId}/disputes`, 'alice', 'POST', dispute)).status, 201, 'a new dispute can follow a closed one');
}));

test('conflict of interest: a moderator cannot resolve a report about themselves', async () => withApi(async req => {
  const r = await req('/reports', 'alice', 'POST', { targetKind: 'USER', targetId: 'mod', reason: 'HARASSMENT', note: 'Rude in a review' });
  assert.equal(r.status, 201);
  const queue = await req('/admin/queue', 'mod');
  assert.equal(queue.data.reports.find((x: any) => x.id === r.data.id).canResolve, false);
  assert.equal((await req(`/admin/reports/${r.data.id}/resolve`, 'mod', 'POST', { decision: 'DISMISSED', note: 'Not me' })).data.error, 'CONFLICT_OF_INTEREST');
}));
