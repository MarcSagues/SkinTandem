// S25-C (ADR-018): browser notifications. No real push service is contacted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey, verify } from 'node:crypto';
import { connectDb, migrate } from '../src/db.ts';
import { vapidKey, identityHasher } from '../src/derived-keys.ts';
import { pushEndpoint, WebPush } from '../src/web-push.ts';
import { testConfig } from './db-target.ts';

const FCM = 'https://fcm.googleapis.com/fcm/send/fictional-browser-1', MOZ = 'https://updates.push.services.mozilla.com/wpush/v2/fictional-2';

test('only the browsers\' own push services are accepted', () => {
  for (const ok of [FCM, MOZ, 'https://web.push.apple.com/abcdefgh', 'https://wns2-par02p.notify.windows.com/w/?token=abc']) assert.equal(pushEndpoint(ok), ok);
  for (const bad of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.test/x', 'https://localhost/x', 'https://127.0.0.1/xxxxxxxxxxxxx', 'https://postgres:5432/', 'https://fcm.googleapis.com:8443/x', 'https://a@fcm.googleapis.com/x', 'https://evilnotify.windows.com/x', 'nope']) assert.equal(pushEndpoint(bad), null, bad);
});

test('keys are stable per deployment and different between deployments', () => {
  const a = Buffer.alloc(32, 1).toString('base64'), b = Buffer.alloc(32, 2).toString('base64');
  assert.equal(vapidKey(a).publicKey, vapidKey(a).publicKey); assert.notEqual(vapidKey(a).publicKey, vapidKey(b).publicKey);
  assert.equal(Buffer.from(vapidKey(a).publicKey, 'base64url').length, 65);
  assert.notEqual(identityHasher(a)('76561190000000001'), identityHasher(b)('76561190000000001'));
});

test('each notification wakes the browser once, with no content; gone browsers are forgotten', async () => {
  const config = await testConfig(), db = await connectDb(config);
  try {
    await migrate(db, config);
    const calls: { url: string; init: RequestInit }[] = [], key = vapidKey();
    let status = 201;
    const push = new WebPush(db, key, 'https://skintandem.test', (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(null, { status }); }) as unknown as typeof fetch);
    const note = (id: string, user: string) => db.query("INSERT INTO notifications(id,user_id,kind,message) VALUES($1,$2,'OFFER_SENT','Bob sent you an offer')", [id, user]);
    await note('old', 'alice');
    await push.subscribe('alice', FCM); await push.subscribe('alice', FCM); await push.subscribe('alice', MOZ);
    assert.equal(await push.deliver(), 0, 'nothing from before turning them on');
    await note('n1', 'alice'); await note('n2', 'alice'); await note('n3', 'bob');
    assert.equal(await push.deliver(), 2, 'one wake-up per browser'); assert.equal(await push.deliver(), 0);
    const { url, init } = calls[0]!, h = init.headers as Record<string, string>;
    assert.equal(init.body, undefined); assert.equal(init.redirect, 'error');
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(h.Authorization!)!, [head, body, sig] = jwt!.split('.');
    assert.equal(k, push.publicKey);
    assert.equal(JSON.parse(Buffer.from(body!, 'base64url').toString()).aud, new URL(url).origin);
    assert.ok(verify('sha256', Buffer.from(head + '.' + body), { key: createPublicKey(key.privateKey), dsaEncoding: 'ieee-p1363' }, Buffer.from(sig!, 'base64url')));
    // The same browser signs in as Bob: Alice's news no longer reach it.
    await push.subscribe('bob', FCM); await push.unsubscribe('alice', FCM);
    assert.equal((await db.query("SELECT 1 FROM push_subscriptions WHERE user_id='bob'")).length, 1, 'nobody turns off another person\'s');
    status = 410; await note('n4', 'bob'); assert.equal(await push.deliver(), 0);
    assert.deepEqual((await db.query<{ endpoint: string }>('SELECT endpoint FROM push_subscriptions')).map(s => s.endpoint), [MOZ]);
  } finally { await db.close(); }
});
