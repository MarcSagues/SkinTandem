import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isSteamUint64,
  parseTradeUrl,
  validateTradeUrl,
  validateSteamId64,
  UnavailableSteamObserver,
  offerMatchesAgreement,
  type AgreementSnapshot,
  type OfferObservation,
  type OfferSnapshot,
  type SteamAssetRef,
} from '../src/index.ts';

// Entirely synthetic IDs and tokens; tests never visit a link or Steam.
const alice = '76561197960265851';
const bob = '76561197960265852';
const canonical = 'https://steamcommunity.com/tradeoffer/new/?partner=123&token=DEMO_ABC';
const time = '2026-12-19T15:00:00.000Z';

test('Steam IDs stay canonical strings; unsafe Number and uint64 overflow are rejected', () => {
  const max = '18446744073709551615';
  assert.equal(validateSteamId64(max), max);
  assert.equal(validateSteamId64(alice), alice);
  for (const bad of [0, 76561197960265851, '0', '01', '-1', '+1', '1e10', '18446744073709551616', '1\n', ' 1', null]) {
    assert.equal(isSteamUint64(bad), false, String(bad));
    assert.throws(() => validateSteamId64(bad));
  }
});

test('trade URL canonicalizes parameter order and binds the partner to the verified recipient', () => {
  assert.equal(validateTradeUrl(canonical, alice), canonical);
  assert.deepEqual(parseTradeUrl('https://steamcommunity.com/tradeoffer/new/?token=DEMO_ABC&partner=123', alice), {
    url: canonical,
    partnerAccountId: '123',
    recipientSteamId64: alice,
  });
  assert.throws(() => validateTradeUrl(canonical, bob), /verified recipient/);
  assert.throws(() => validateTradeUrl(canonical, 76561197960265851 as unknown as string));
});

test('trade URL rejects dangerous or noncanonical targets, query keys, ranges and hidden characters', () => {
  for (const bad of [
    canonical.replace('https:', 'http:'),
    canonical.replace('steamcommunity.com', 'steamcommunity.com.evil.test'),
    canonical.replace('steamcommunity.com', 'user@steamcommunity.com'),
    canonical.replace('steamcommunity.com', 'steamcommunity.com:443'),
    canonical.replace('steamcommunity.com', 'steamcommunity.com.'),
    canonical.replace('steamcommunity.com', 'www.steamcommunity.com'),
    canonical.replace('https://', 'https:\\\\'),
    canonical.replace('tradeoffer/new/', 'tradeoffer/new/../new/'),
    canonical.replace('tradeoffer/new/', 'tradeoffer/new'),
    canonical.replace('tradeoffer/new/', 'tradeoffer/%6eew/'),
    canonical.replace('partner=123', 'partner=0'),
    canonical.replace('partner=123', 'partner=000123'),
    canonical.replace('partner=123', 'partner=4294967296'),
    canonical.replace('token=DEMO_ABC', 'token=ABC'),
    canonical.replace('token=DEMO_ABC', 'token=DEMO%5FABC'),
    canonical + '&next=https://evil.test',
    canonical + '&token=OTHER_DEMO',
    canonical + '&partner=124',
    canonical + '#foo', canonical + '\n', '\t' + canonical,
  ]) assert.throws(() => validateTradeUrl(bad), /Invalid Steam trade URL/, bad);
});

test('disabled provider reports no verified capability or Steam outcome', async () => {
  const observer = new UnavailableSteamObserver(() => new Date(time));
  assert.deepEqual(await observer.capabilities(), { identity: false, inventory: false, offerStatus: false, tradeHistory: false, initiator: false });
  const expected = { verification: 'UNAVAILABLE', reason: 'NOT_AUTHORIZED', observedAt: time };
  assert.deepEqual(await observer.inventory({ steamId: alice }), expected);
  assert.deepEqual(await observer.observeOffer({ offerId: '123', participants: [alice, bob] }), expected);
  assert.deepEqual(await observer.observeTrade({ tradeId: '123', participants: [alice, bob] }), expected);
});

const asset = (ownerSteamId64: string, assetId: string): SteamAssetRef => ({ ownerSteamId64, appId: 730, contextId: '2', assetId, amount: 1 });
const agreement: AgreementSnapshot = { offerId: '18446744073709551614', senderSteamId64: alice, recipientSteamId64: bob, offeredAssets: [asset(alice, '15'), asset(alice, '16')], requestedAssets: [asset(bob, '17')] };
// Test-only structural shape representing a future server-trusted adapter. No real grant.
const testObservation = (patch: Partial<OfferSnapshot> = {}): OfferObservation => ({ verification: 'AUTHORIZED_SOURCE', providerId: 'test-only', observationId: 'test-only-1', observedAt: time, data: { ...agreement, state: 'DECLINED', updatedAt: time, ...patch } });

test('exact offer matching requires verified provenance and checks the offer, direction, sides, IDs and quantities', () => {
  assert.equal(offerMatchesAgreement(agreement, testObservation({ offeredAssets: [...agreement.offeredAssets].reverse() })), true);
  for (const patch of [
    { offerId: '321' },
    { recipientSteamId64: alice },
    { senderSteamId64: bob, recipientSteamId64: alice },
    { offeredAssets: [agreement.offeredAssets[0]!] },
    { offeredAssets: [agreement.offeredAssets[0]!, agreement.offeredAssets[0]!] },
    { offeredAssets: [asset(bob, '15'), asset(alice, '16')] },
    { requestedAssets: [{ ...agreement.requestedAssets[0]!, amount: 2 }] },
    { requestedAssets: [asset(bob, '18')] },
  ]) assert.equal(offerMatchesAgreement(agreement, testObservation(patch)), false);
  const data = { ...agreement, state: 'DECLINED' as const, updatedAt: time };
  assert.equal(offerMatchesAgreement(agreement, { verification: 'SIMULATED', observedAt: time, data }), false);
  assert.equal(offerMatchesAgreement(agreement, { verification: 'UNAVAILABLE', observedAt: time, reason: 'NOT_AUTHORIZED' }), false);
});
