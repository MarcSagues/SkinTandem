import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSteamOpenIdRedirect, preflightSteamOpenIdCallback, steamOpenIdReturnTo,
  STEAM_OPENID_ENDPOINT, UnavailableSteamAssertionVerifier, verifySteamOpenIdCallback,
  type SteamAssertionVerifier, type SteamOpenIdConfig, type SteamOpenIdPreflight,
} from '../src/openid.ts';

const CONFIG: SteamOpenIdConfig = {
  realm: 'https://skintandem.example', callbackUrl: 'https://skintandem.example/api/v1/auth/steam/callback',
};
const STATE = Buffer.alloc(32, 0xab).toString('base64url');
const NOW = new Date('2026-12-19T13:40:00.000Z');
const STEAM_ID = '76561198000000000';
const CLAIMED_ID = `https://steamcommunity.com/openid/id/${STEAM_ID}`;
const NONCE = '2026-12-19T13:39:30Zfixture_nonce';
const SIGNED = 'op_endpoint,return_to,response_nonce,assoc_handle,claimed_id,identity';
const RETURN_TO = `${CONFIG.callbackUrl}?state=${STATE}`;

function callback(overrides: Record<string, string | undefined> = {}): string {
  const params: Record<string, string | undefined> = {
    state: STATE, 'openid.ns': 'http://specs.openid.net/auth/2.0', 'openid.mode': 'id_res',
    'openid.op_endpoint': STEAM_OPENID_ENDPOINT, 'openid.claimed_id': CLAIMED_ID,
    'openid.identity': CLAIMED_ID, 'openid.return_to': RETURN_TO, 'openid.response_nonce': NONCE,
    'openid.assoc_handle': 'fixture-handle', 'openid.signed': SIGNED, 'openid.sig': 'ZmFrZQ==', ...overrides,
  };
  return `${CONFIG.callbackUrl}?${new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => entry[1] !== undefined))}`;
}

const preflight = (url: string) => preflightSteamOpenIdCallback(CONFIG, STATE, url, NOW);

function rejected(url: string): void {
  assert.throws(() => preflight(url), { message: 'Invalid Steam OpenID callback' });
}

test('Steam OpenID redirect contains only the fixed Steam endpoint and registered return URL', () => {
  const url = new URL(buildSteamOpenIdRedirect(CONFIG, STATE));
  assert.equal(`${url.origin}${url.pathname}`, STEAM_OPENID_ENDPOINT);
  assert.equal(url.searchParams.get('openid.ns'), 'http://specs.openid.net/auth/2.0');
  assert.equal(url.searchParams.get('openid.mode'), 'checkid_setup');
  assert.equal(url.searchParams.get('openid.claimed_id'), 'http://specs.openid.net/auth/2.0/identifier_select');
  assert.equal(url.searchParams.get('openid.identity'), 'http://specs.openid.net/auth/2.0/identifier_select');
  assert.equal(url.searchParams.get('openid.return_to'), RETURN_TO);
  assert.equal(url.searchParams.get('openid.realm'), `${CONFIG.realm}/`);
  assert.equal(steamOpenIdReturnTo(CONFIG, STATE), RETURN_TO);
});

test('rejects unregistered callback, unsafe realm, normalization tricks and noncanonical state', () => {
  for (const config of [
    { ...CONFIG, realm: 'http://skintandem.example' },
    { ...CONFIG, realm: 'https://*.skintandem.example' },
    { ...CONFIG, realm: 'https://skintandem.example/a' },
    { ...CONFIG, realm: 'https://skintandem.example:443/' },
    { ...CONFIG, callbackUrl: 'https://attacker.example/callback' },
    { ...CONFIG, callbackUrl: 'https://skintandem.example:443/callback' },
    { ...CONFIG, callbackUrl: 'https://skintandem.example@attacker.example/callback' },
    { ...CONFIG, callbackUrl: 'https://skintandem.example/callback?next=evil' },
    { ...CONFIG, callbackUrl: 'https://skintandem.example/callback#' },
    { ...CONFIG, callbackUrl: 'https://skintandem.example/a/../callback' },
    { ...CONFIG, callbackUrl: 'https://skintandem.example/a%2fcallback' },
  ]) assert.throws(() => buildSteamOpenIdRedirect(config, STATE), { message: 'Invalid Steam OpenID configuration' });
  for (const state of ['', 'a'.repeat(43), STATE + '=', STATE + '\n', STATE.slice(0, -1), 'a'.repeat(42) + '+']) {
    assert.throws(() => buildSteamOpenIdRedirect(CONFIG, state), { message: 'Invalid Steam OpenID state' });
  }
});

test('preflight accepts only exact public individual Steam ID identities, never proves authenticity', () => {
  for (const scheme of ['http', 'https']) {
    const claimedId = `${scheme}://steamcommunity.com/openid/id/${STEAM_ID}`;
    const url = callback({ 'openid.claimed_id': claimedId, 'openid.identity': claimedId });
    const result = preflight(url);
    const { openIdParams, ...rest } = result;
    assert.deepEqual(rest, { steamId64: STEAM_ID, claimedId, responseNonce: NONCE, returnTo: RETURN_TO,
      callbackUrl: url, endpoint: STEAM_OPENID_ENDPOINT });
    // Exactly the openid.* fields received, decoded; our own state parameter is never forwarded to Steam.
    assert.equal(openIdParams.every(([k]) => k.startsWith('openid.')), true);
    assert.equal(openIdParams.find(([k]) => k === 'openid.claimed_id')?.[1], claimedId);
    assert.equal('verification' in result, false);
    assert.equal(Object.isFrozen(result), true);
  }
  for (const id of ['76561197960265729', '76561202255233023']) {
    const claimedId = `https://steamcommunity.com/openid/id/${id}`;
    assert.equal(preflight(callback({ 'openid.claimed_id': claimedId, 'openid.identity': claimedId })).steamId64, id);
  }
  for (const bad of [
    'https://attacker.example/openid/id/' + STEAM_ID, `https://steamcommunity.com@attacker.example/openid/id/${STEAM_ID}`,
    `https://steamcommunity.com:443/openid/id/${STEAM_ID}`, `https://steamcommunity.com./openid/id/${STEAM_ID}`,
    `https://steamcommunity.com/openid/id/${STEAM_ID}?x=1`, `https://steamcommunity.com/openid/id/${STEAM_ID}#x`,
    `https://steamcommunity.com/openid/id/${STEAM_ID}/`, `https://steamcommunity.com/openid/id/0${STEAM_ID}`,
    `ftp://steamcommunity.com/openid/id/${STEAM_ID}`, 'https://steamcommunity.com/openid/id/76561197960265728',
    'https://steamcommunity.com/openid/id/76561202255233024', 'https://steamcommunity.com/openid/id/18446744073709551615',
  ]) rejected(callback({ 'openid.claimed_id': bad, 'openid.identity': bad }));
  rejected(callback({ 'openid.identity': CLAIMED_ID.replace('https:', 'http:') }));
});

test('rejects callback endpoint/return URL mismatches, wrong mode, state, duplicates and extra fields', () => {
  const url = callback();
  for (const bad of [
    url.replace(CONFIG.realm, 'https://attacker.example'),
    url.replace(CONFIG.realm, 'https://skintandem.example:443'),
    url.replace('/api/v1/', '/api/x/../v1/'), url + '#x', url + '&state=' + STATE,
    url + '&openid.sig=ZmFrZQ%3D%3D', url + '&openid%2Esig=ZmFrZQ%3D%3D', url + '&unrecognized=1',
    url + '&openid.ns.extension=http%3A%2F%2Fattacker.example', url + '&', url + '\n',
    callback({ 'openid.ns': 'http://openid.net/signon/1.1' }),
    callback({ 'openid.mode': 'cancel' }), callback({ 'openid.op_endpoint': 'https://steamcommunity.com/openid' }),
    callback({ 'openid.op_endpoint': 'http://steamcommunity.com/openid/login' }),
    callback({ 'openid.op_endpoint': 'https://steamcommunity.com:443/openid/login' }),
    callback({ 'openid.op_endpoint': 'https://steamcommunity.com/openid/login?x=1' }),
    callback({ 'openid.op_endpoint': 'https://steamcommunity.com/openid/login@attacker.example' }),
    callback({ 'openid.return_to': CONFIG.callbackUrl }), callback({ 'openid.return_to': RETURN_TO + '&next=evil' }),
    callback({ 'openid.return_to': RETURN_TO.replace(CONFIG.realm, 'https://attacker.example') }),
    callback({ state: Buffer.alloc(32, 0x11).toString('base64url') }), callback({ state: undefined }),
    callback({ 'openid.assoc_handle': 'a'.repeat(9000) }),
    url.replace('fixture-handle', '%ZZ'), url.replace('fixture-handle', '%C0%AF'),
  ]) rejected(bad);
});

test('rejects unsigned mandatory fields, duplicate or unrecognized signed fields and malformed signatures', () => {
  for (const field of SIGNED.split(',')) {
    rejected(callback({ 'openid.signed': SIGNED.split(',').filter((name) => name !== field).join(',') }));
    rejected(callback({ [`openid.${field}`]: undefined }));
  }
  for (const signed of [SIGNED + ',claimed_id', SIGNED + ',arbitrary', SIGNED + ',', SIGNED + ',invalidate_handle', SIGNED + ', mode']) {
    rejected(callback({ 'openid.signed': signed }));
  }
  for (const sig of ['', 'malformed?', 'ZmFrZQ=', 'ZmFrZQ', 'ZmFrZQ===', 'Zg_=', 'a'.repeat(513)]) {
    rejected(callback({ 'openid.sig': sig }));
  }
  preflight(callback({ 'openid.signed': `${SIGNED},ns,mode,invalidate_handle`, 'openid.invalidate_handle': 'fixture-invalidated' }));
});

test('nonce preflight checks real UTC dates and bounded age/future skew; replay remains a DB obligation', () => {
  for (const nonce of [
    '2026-12-19T13:34:59Znonce', '2026-12-19T13:41:01Znonce', '2026-02-30T13:40:00Znonce',
    '2026-12-19T13:39:30+00:00nonce', '2026-12-19T13:39:30.000Znonce', '2026-12-19T13:39:30Z',
    '2026-12-19T13:39:30Zsp ace', '2026-12-19T13:39:30Z' + 'x'.repeat(256),
  ]) rejected(callback({ 'openid.response_nonce': nonce }));
  for (const nonce of ['2026-12-19T13:35:00Znonce', '2026-12-19T13:41:00Znonce']) {
    assert.equal(preflight(callback({ 'openid.response_nonce': nonce })).responseNonce, nonce);
  }
});

test('wrapper fails closed, rejects before verification and never elevates simulated evidence', async () => {
  let calls = 0;
  const fixtureVerifier: SteamAssertionVerifier = {
    async verify(input: SteamOpenIdPreflight) {
      calls++;
      assert.equal(Object.isFrozen(input), true);
      assert.equal(input.returnTo, RETURN_TO);
      return { verification: 'SIMULATED', steamId64: input.steamId64 };
    },
  };
  assert.deepEqual(await verifySteamOpenIdCallback(CONFIG, STATE, callback({ 'openid.mode': 'cancel' }), fixtureVerifier, NOW), { verification: 'REJECTED' });
  assert.equal(calls, 0);
  assert.deepEqual(await verifySteamOpenIdCallback(CONFIG, STATE, callback(), fixtureVerifier, NOW), {
    verification: 'SIMULATED', steamId64: STEAM_ID, responseNonce: NONCE, returnTo: RETURN_TO,
  });
  assert.equal(calls, 1);
  assert.deepEqual(await verifySteamOpenIdCallback(CONFIG, STATE, callback(), new UnavailableSteamAssertionVerifier(), NOW), { verification: 'UNAVAILABLE' });
  assert.deepEqual(await verifySteamOpenIdCallback(CONFIG, STATE, callback(), { async verify() { throw new Error('test failure'); } }, NOW), { verification: 'UNAVAILABLE' });
  assert.deepEqual(await verifySteamOpenIdCallback(CONFIG, STATE, callback(), { async verify() { return { verification: 'VERIFIED', steamId64: '76561198000000001' }; } }, NOW), { verification: 'REJECTED' });
  assert.deepEqual(await verifySteamOpenIdCallback(CONFIG, STATE, callback(), { async verify() { return { verification: 'REJECTED' }; } }, NOW), { verification: 'REJECTED' });
});

test('only a trusted injected verifier can supply a VERIFIED outcome; this is a contract test, not Steam evidence', async () => {
  const internalContractTestDouble: SteamAssertionVerifier = {
    async verify(input) { return { verification: 'VERIFIED', steamId64: input.steamId64 }; },
  };
  assert.deepEqual(await verifySteamOpenIdCallback(CONFIG, STATE, callback(), internalContractTestDouble, NOW), {
    verification: 'VERIFIED', steamId64: STEAM_ID, responseNonce: NONCE, returnTo: RETURN_TO,
  });
});

test('accepts the exact signed-field list and handle format real Steam responses use', () => {
  // Shape of real Steam id_res responses (public examples): `signed` is itself signed, assoc_handle is numeric.
  const url = callback({ 'openid.signed': 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle', 'openid.assoc_handle': '1234567890', 'openid.sig': 'W0u5DRbtHE1GG0ZKXjerUZDUGmc=' });
  assert.equal(preflight(url).steamId64, STEAM_ID);
  rejected(callback({ 'openid.signed': 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce' }));
  rejected(callback({ 'openid.signed': 'signed,signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle' }));
});
