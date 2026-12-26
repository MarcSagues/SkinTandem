// S26-AJ (ADR-020): notices of the iPhone app. Apple is a local HTTP/2 server; nothing leaves the machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http2';
import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { connectDb, migrate } from '../src/db.ts';
import { vapidKey } from '../src/derived-keys.ts';
import { pushEndpoint, WebPush } from '../src/web-push.ts';
import { KNOWN, appleDevice, applePayload, ApplePush } from '../src/apple-push.ts';
import { testConfig } from './db-target.ts';

const A = 'a'.repeat(64), B = 'b'.repeat(64), url = (d: string) => 'https://api.push.apple.com/3/device/' + d;
const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const config = { keyBase64: Buffer.from(privateKey.export({ type: 'pkcs8', format: 'pem' })).toString('base64'), keyId: 'ABCDE12345', teamId: 'TEAM123456', topic: 'com.skintandem.app' };

async function apple(answer: (device: string) => [number, string?]) {
  const seen: { device: string; headers: Record<string, unknown>; body: any }[] = [], server = createServer();
  server.on('stream', (stream, headers) => {
    let body = ''; stream.setEncoding('utf8'); stream.on('data', d => { body += d; });
    stream.on('end', () => {
      const device = String(headers[':path']).split('/').pop()!; seen.push({ device, headers, body: JSON.parse(body) });
      const [status, reason] = answer(device); stream.respond({ ':status': status }); stream.end(reason ? JSON.stringify({ reason }) : undefined);
    });
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  return { seen, host: 'http://127.0.0.1:' + (server.address() as AddressInfo).port, close: () => new Promise<void>(r => server.close(() => r())) };
}

test('only the exact address of a phone is accepted', () => {
  assert.equal(pushEndpoint(url(A)), url(A)); assert.equal(appleDevice(url(A)), A);
  for (const bad of [url('A'.repeat(64)), url(A) + '/x', url(A) + '?x=1', url('a'.repeat(63)), 'https://api.push.apple.com/x' + A, 'https://api.push.apple.com:8443/3/device/' + A, url('../' + A)]) assert.equal(pushEndpoint(bad), null, bad);
});

test('Apple gets a kind and a trade, never names, skins or messages', () => {
  assert.deepEqual(applePayload({ kind: 'OFFER_SENT', tradeId: 't-1' }), { aps: { alert: { 'loc-key': 'PUSH_OFFER' }, sound: 'default', 'thread-id': 't-1' }, trade: 't-1' });
  assert.deepEqual(applePayload({ kind: 'REQUEST_MATCH', tradeId: null }), { aps: { alert: { 'loc-key': 'PUSH_REQUEST_MATCH' }, sound: 'default' }, open: 'looking-for' });
  assert.deepEqual(applePayload({ kind: 'SOMETHING_NEW', tradeId: null }), { aps: { alert: { 'loc-key': 'PUSH_NEWS' }, sound: 'default' } });
});

test('every sentence the server can ask for exists in the app, in both languages', () => {
  const strings = JSON.parse(readFileSync('apps/ios/SkinTandem/Localizable.xcstrings', 'utf8')).strings;
  for (const kind of [...KNOWN, 'OFFER', 'NEWS']) for (const l of ['es', 'en']) assert.ok(strings['PUSH_' + kind]?.localizations[l]?.stringUnit.value, kind + ' ' + l);
});

test('one signed token for many notices, and a new one before the hour', () => {
  let now = 1_800_000_000_000; const p = new ApplePush(config, 'http://127.0.0.1:1', () => now), first = p.token();
  now += 39 * 60_000; assert.equal(p.token(), first); now += 2 * 60_000; assert.notEqual(p.token(), first);
  const [h, c, s] = first.split('.'); assert.deepEqual(JSON.parse(Buffer.from(h!, 'base64url').toString()), { alg: 'ES256', kid: 'ABCDE12345' });
  assert.equal(JSON.parse(Buffer.from(c!, 'base64url').toString()).iss, 'TEAM123456');
  assert.ok(verify('sha256', Buffer.from(h + '.' + c), { key: createPublicKey(privateKey), dsaEncoding: 'ieee-p1363' }, Buffer.from(s!, 'base64url')));
  assert.throws(() => new ApplePush({ ...config, keyId: 'x' })); assert.throws(() => new ApplePush({ ...config, keyBase64: 'bm9wZQ==' }));
});

test('no answer from Apple is a failure, not a crash', async () => {
  assert.deepEqual(await new ApplePush(config, 'http://127.0.0.1:1').send([{ device: A, news: { kind: 'TEST', tradeId: null } }]), [{ result: 'failed', reason: 'NoAnswer' }]);
});

test('each person gets their own news; phones without the app are forgotten', async () => {
  const c = await testConfig(), db = await connectDb(c), server = await apple(d => d === B ? [410, 'Unregistered'] : [200]), logs: any[] = [];
  let clock = Date.now();
  try {
    await migrate(db, c);
    const push = new WebPush(db, vapidKey(), 'https://skintandem.test', (async () => { throw new Error('no browser here'); }) as unknown as typeof fetch, () => clock, new ApplePush(config, server.host), x => logs.push(x));
    const note = (id: string, user: string, kind: string) => db.query("INSERT INTO notifications(id,user_id,kind,message) VALUES($1,$2,$3,'Bob: secret text')", [id, user, kind]);
    await note('old', 'alice', 'OFFER_SENT'); await push.subscribe('alice', url(A)); await push.subscribe('bob', url(B));
    assert.equal(await push.deliver(), 0);
    await note('1', 'alice', 'MESSAGE_RECEIVED'); await note('2', 'alice', 'MESSAGE_RECEIVED'); await note('3', 'alice', 'AGREEMENT_REACHED'); await note('4', 'bob', 'OFFER_SENT'); await note('5', 'charlie', 'OFFER_SENT');
    assert.equal(await push.deliver(), 2); assert.equal(await push.deliver(), 0);
    assert.deepEqual(server.seen.filter(x => x.device === A).map(x => x.body.aps.alert['loc-key']).sort(), ['PUSH_AGREEMENT_REACHED', 'PUSH_MESSAGE_RECEIVED']);
    assert.equal(JSON.stringify(server.seen).includes('secret'), false);
    assert.equal(server.seen[0]!.headers['apns-topic'], 'com.skintandem.app'); assert.match(String(server.seen[0]!.headers.authorization), /^bearer /);
    assert.deepEqual((await db.query<{ endpoint: string }>('SELECT endpoint FROM push_subscriptions')).map(x => x.endpoint), [url(A)]);
    // The test notice: only to your own phone, and not over and over.
    await assert.rejects(push.test('bob', url(A)), /Turn the notifications on/); assert.deepEqual(await push.test('alice', url(A)), { sent: true });
    await assert.rejects(push.test('alice', url(A)), /Too many/); clock += 21_000; assert.deepEqual(await push.test('alice', url(A)), { sent: true });
    assert.deepEqual(logs, []);
    // Without the key the phone is told, instead of waiting for notices that never come.
    const off = new WebPush(db, vapidKey(), 'https://skintandem.test'); assert.equal(off.iphone, false); await assert.rejects(off.subscribe('alice', url(A)), /not available yet/);
  } finally { await server.close(); await db.close(); }
});

test('a wrong key is written down by its reason, without the address', async () => {
  const c = await testConfig(), db = await connectDb(c), server = await apple(() => [403, 'InvalidProviderToken']), logs: any[] = [];
  try {
    await migrate(db, c);
    const push = new WebPush(db, vapidKey(), 'https://skintandem.test', undefined, undefined, new ApplePush(config, server.host), x => logs.push(x));
    await push.subscribe('alice', url(A)); assert.deepEqual(await push.test('alice', url(A)), { sent: false });
    assert.deepEqual(logs, [{ level: 'warn', msg: 'push_apple_failed', error: 'InvalidProviderToken' }]); assert.equal((await db.query('SELECT 1 FROM push_subscriptions')).length, 1);
  } finally { await server.close(); await db.close(); }
});
