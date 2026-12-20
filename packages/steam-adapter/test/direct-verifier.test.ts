import { test } from 'node:test';
import assert from 'node:assert/strict';
import { preflightSteamOpenIdCallback, SteamDirectVerifier, STEAM_OPENID_ENDPOINT, type ProviderFetch, type SteamOpenIdConfig } from '../src/openid.ts';

const CONFIG: SteamOpenIdConfig = { realm: 'https://skintandem.example', callbackUrl: 'https://skintandem.example/api/v1/auth/steam/callback' };
const STATE = Buffer.alloc(32, 0xcd).toString('base64url');
const NOW = new Date('2026-12-19T13:40:00.000Z');
const STEAM_ID = '76561198000000000';
const CLAIMED = `https://steamcommunity.com/openid/id/${STEAM_ID}`;
const RETURN_TO = `${CONFIG.callbackUrl}?state=${STATE}`;
const assertion = () => preflightSteamOpenIdCallback(CONFIG, STATE, `${CONFIG.callbackUrl}?${new URLSearchParams({
  state: STATE, 'openid.ns': 'http://specs.openid.net/auth/2.0', 'openid.mode': 'id_res', 'openid.op_endpoint': STEAM_OPENID_ENDPOINT,
  'openid.claimed_id': CLAIMED, 'openid.identity': CLAIMED, 'openid.return_to': RETURN_TO, 'openid.response_nonce': '2026-12-19T13:39:30Zabc',
  'openid.assoc_handle': '1234567890', 'openid.signed': 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle', 'openid.sig': 'c2lnbmF0dXJl',
})}`, NOW);

type Call = { url: string; init: Parameters<ProviderFetch>[1] };
function provider(status: number, body: string, headers: Record<string, string> = {}) {
  const calls: Call[] = [];
  const fetchImpl: ProviderFetch = async (url, init) => { calls.push({ url, init }); return { status, headers: { get: (n: string) => headers[n.toLowerCase()] ?? null }, text: async () => body }; };
  return { calls, fetchImpl };
}
const OK = 'ns:http://specs.openid.net/auth/2.0\nis_valid:true\n';

test('posts the exact received fields back to the fixed Steam endpoint as check_authentication', async () => {
  const p = provider(200, OK);
  assert.deepEqual(await new SteamDirectVerifier(p.fetchImpl).verify(assertion()), { verification: 'VERIFIED', steamId64: STEAM_ID });
  assert.equal(p.calls.length, 1);
  const { url, init } = p.calls[0]!;
  assert.equal(url, STEAM_OPENID_ENDPOINT);
  assert.equal(init.method, 'POST');
  assert.equal(init.redirect, 'manual');
  assert.equal(init.headers['content-type'], 'application/x-www-form-urlencoded');
  const sent = new URLSearchParams(init.body);
  assert.equal(sent.get('openid.mode'), 'check_authentication');
  assert.equal(sent.get('openid.sig'), 'c2lnbmF0dXJl');
  assert.equal(sent.get('openid.claimed_id'), CLAIMED);
  assert.equal(sent.get('openid.return_to'), RETURN_TO);
  assert.equal(sent.has('state'), false, 'our own state is never sent to Steam');
  assert.equal([...sent.keys()].every(k => k.startsWith('openid.')), true);
});

test('only an explicit is_valid:true under the OpenID 2.0 namespace verifies', async () => {
  const cases: Array<[number, string, Record<string, string>, string]> = [
    [200, 'ns:http://specs.openid.net/auth/2.0\nis_valid:false\n', {}, 'REJECTED'],
    [200, 'is_valid:true\n', {}, 'UNAVAILABLE'],
    [200, 'ns:http://specs.openid.net/auth/1.1\nis_valid:true\n', {}, 'UNAVAILABLE'],
    [200, 'ns:http://specs.openid.net/auth/2.0\nis_valid:true\nis_valid:false\n', {}, 'UNAVAILABLE'],
    [200, 'ns:http://specs.openid.net/auth/2.0\nis_valid:yes\n', {}, 'UNAVAILABLE'],
    [200, '<html>is_valid:true</html>', {}, 'UNAVAILABLE'],
    [302, OK, { location: 'https://evil.example/' }, 'UNAVAILABLE'],
    [500, OK, {}, 'UNAVAILABLE'],
    [200, OK, { 'content-length': '999999' }, 'UNAVAILABLE'],
    [200, OK + 'x'.repeat(5000), {}, 'UNAVAILABLE'],
  ];
  for (const [status, body, headers, expected] of cases) {
    const result = await new SteamDirectVerifier(provider(status, body, headers).fetchImpl).verify(assertion());
    assert.equal(result.verification, expected, `${status} ${body.slice(0, 40)}`);
  }
});

test('network failures and timeouts fail closed as UNAVAILABLE', async () => {
  const failing: ProviderFetch = async () => { throw new TypeError('fetch failed'); };
  assert.deepEqual(await new SteamDirectVerifier(failing).verify(assertion()), { verification: 'UNAVAILABLE' });
  const hanging: ProviderFetch = (_url, init) => new Promise((_r, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
  const started = Date.now();
  assert.deepEqual(await new SteamDirectVerifier(hanging, 50).verify(assertion()), { verification: 'UNAVAILABLE' });
  assert(Date.now() - started < 2000);
});

test('an assertion pointing at another endpoint is never sent anywhere', async () => {
  const p = provider(200, OK);
  const forged = { ...assertion(), endpoint: 'https://evil.example/openid/login' } as unknown as ReturnType<typeof assertion>;
  assert.deepEqual(await new SteamDirectVerifier(p.fetchImpl).verify(forged), { verification: 'REJECTED' });
  assert.equal(p.calls.length, 0);
});
