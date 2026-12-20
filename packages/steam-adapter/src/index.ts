/** Read-only Steam integration boundary. No live credentials, requests or trade writes. */
export type SteamID64 = string;
export type SteamOfferID = string;
export type SteamTradeID = string;
export type SteamAssetID = string;

const MAX_UINT64 = 18_446_744_073_709_551_615n;
const MAX_ACCOUNT_ID = 4_294_967_295n;
const PUBLIC_INDIVIDUAL_ID_BASE = 76_561_197_960_265_728n;
const TRADE_LINK_PREFIX = 'https://steamcommunity.com/tradeoffer/new/';

/** Input from JSON must be a canonical decimal string, never a JS number. */
export function isSteamUint64(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,19}$/.test(value) && !/\D/.test(value) && BigInt(value) <= MAX_UINT64;
}

export function validateSteamId64(value: unknown): SteamID64 {
  if (!isSteamUint64(value)) throw new Error('Invalid SteamID64: a positive uint64 decimal string is required');
  return value;
}

export function validateSteamOfferId(value: unknown): SteamOfferID {
  if (!isSteamUint64(value)) throw new Error('Invalid Steam offer ID: a positive uint64 decimal string is required');
  return value;
}

export interface ValidatedTradeUrl {
  /** Secret-bearing link: never put it in public profiles, events, or logs. */
  readonly url: string;
  readonly partnerAccountId: string;
  readonly recipientSteamId64: SteamID64;
}

/**
 * Strict shape allowlist for a manually opened Steam trade link. Never requests the URL.
 * Does not prove that the token is current or that the trade is available. Production
 * callers MUST supply the verified recipient SteamID to bind the link to the right account.
 */
export function parseTradeUrl(input: unknown, expectedRecipientSteamId64?: SteamID64): ValidatedTradeUrl {
  const invalid = () => new Error('Invalid Steam trade URL'); // no raw secret in errors
  if (typeof input !== 'string' || input.length > 200 || /[^\x21-\x7E]/.test(input) || !input.startsWith(`${TRADE_LINK_PREFIX}?`)) {
    throw invalid();
  }
  // Match raw URL syntax to prevent browser normalization of alternate hosts, paths,
  // credentials, ports, percent escapes, backslashes, fragments and hidden whitespace.
  const params = input.slice(TRADE_LINK_PREFIX.length + 1).split('&');
  if (params.length !== 2) throw invalid();
  const partnerParam = params.find((p) => p.startsWith('partner='));
  const tokenParam = params.find((p) => p.startsWith('token='));
  if (partnerParam === undefined || tokenParam === undefined) throw invalid();
  const partner = partnerParam.slice('partner='.length);
  const token = tokenParam.slice('token='.length);
  // Token format is a conservative input-validation policy, not an official Steam API contract.
  if (!/^[1-9][0-9]{0,9}$/.test(partner) || !/^[A-Za-z0-9_-]{8,64}$/.test(token)) throw invalid();
  const accountId = BigInt(partner);
  if (accountId > MAX_ACCOUNT_ID) throw invalid();
  const recipientSteamId64 = (PUBLIC_INDIVIDUAL_ID_BASE + accountId).toString();
  if (expectedRecipientSteamId64 !== undefined) {
    if (!isSteamUint64(expectedRecipientSteamId64) || recipientSteamId64 !== expectedRecipientSteamId64) {
      throw new Error('Steam trade URL does not match the verified recipient');
    }
  }
  return Object.freeze({
    url: `${TRADE_LINK_PREFIX}?partner=${partner}&token=${token}`,
    partnerAccountId: partner,
    recipientSteamId64,
  });
}

export function validateTradeUrl(input: unknown, expectedRecipientSteamId64?: SteamID64): string {
  return parseTradeUrl(input, expectedRecipientSteamId64).url;
}

/** Source quality, independent from Steam's external status. */
export type EvidenceSource = 'AUTHORIZED_SOURCE' | 'USER_REPORTED' | 'SIMULATED' | 'UNAVAILABLE';
export interface SteamCapabilities {
  readonly identity: boolean;
  readonly inventory: boolean;
  readonly offerStatus: boolean;
  readonly tradeHistory: boolean;
  readonly initiator: boolean;
}

export interface SteamAssetRef {
  readonly ownerSteamId64: SteamID64;
  readonly appId: 730; // CS2 only
  readonly contextId: string;
  readonly assetId: SteamAssetID;
  readonly amount: number;
}

export type SteamExternalOfferState =
  'PENDING' | 'NEEDS_CONFIRMATION' | 'ACCEPTED' | 'DECLINED' |
  'CANCELED_BY_SENDER' | 'EXPIRED' | 'INVALID' | 'COUNTERED' | 'UNKNOWN';

export type SteamExternalTradeState = 'PROTECTED' | 'FINALIZED' | 'REVERSED' | 'UNKNOWN';

/**
 * Type-only interface for a server-authorized adapter. A field in an HTTP request
 * is NEVER a grant. Only an internal provider may produce this after its capability
 * is approved. No instance in this package emits AUTHORIZED_SOURCE evidence.
 */
export interface AuthorizedEvidence<T> {
  readonly verification: 'AUTHORIZED_SOURCE';
  readonly providerId: string;
  readonly observationId: string;
  readonly observedAt: string;
  readonly data: T;
}

/** Synthetic evidence must stay in test/preview and is never production verification. */
export interface SimulatedEvidence<T> {
  readonly verification: 'SIMULATED';
  readonly observedAt: string;
  readonly data: T;
}

export type UnavailableReason = 'NOT_AUTHORIZED' | 'PRIVACY_RESTRICTED' | 'PROVIDER_UNAVAILABLE' | 'RATE_LIMITED' | 'UNSUPPORTED';
export interface UnavailableEvidence {
  readonly verification: 'UNAVAILABLE';
  readonly reason: UnavailableReason;
  readonly observedAt: string;
}

export type SteamObservation<T> = AuthorizedEvidence<T> | SimulatedEvidence<T> | UnavailableEvidence;

export interface OfferSnapshot {
  readonly offerId: SteamOfferID;
  readonly senderSteamId64: SteamID64;
  readonly recipientSteamId64: SteamID64;
  readonly offeredAssets: readonly SteamAssetRef[]; // sender gives
  readonly requestedAssets: readonly SteamAssetRef[]; // recipient gives
  readonly state: SteamExternalOfferState;
  readonly updatedAt: string;
  readonly tradeId?: SteamTradeID;
}

export interface TradeSnapshot {
  readonly tradeId: SteamTradeID;
  readonly offerId?: SteamOfferID;
  readonly senderSteamId64: SteamID64;
  readonly recipientSteamId64: SteamID64;
  /** Correlation uses pre-exchange IDs, not inferred post-exchange asset IDs. */
  readonly offeredAssets: readonly SteamAssetRef[];
  readonly requestedAssets: readonly SteamAssetRef[];
  readonly state: SteamExternalTradeState;
  readonly completedAt: string;
  readonly protectedUntil?: string;
  readonly reversedAt?: string;
  /** Optional explicit attribution from the authorized source; never inferred from a cooldown. */
  readonly reversalInitiatorSteamId64?: SteamID64;
}

export interface InventoryPage {
  readonly steamId64: SteamID64;
  readonly assets: readonly SteamAssetRef[];
  readonly cursor?: string;
  readonly snapshotComplete: boolean;
}

export type OfferObservation = SteamObservation<OfferSnapshot>;
export type TradeObservation = SteamObservation<TradeSnapshot>;
export type InventoryObservation = SteamObservation<InventoryPage>;
export interface SteamObserver {
  capabilities(): Promise<SteamCapabilities>;
  inventory(input: { steamId: SteamID64; cursor?: string }): Promise<InventoryObservation>;
  observeOffer(input: { offerId: SteamOfferID; participants: readonly string[] }): Promise<OfferObservation>;
  observeTrade(input: { tradeId: SteamTradeID; participants: readonly string[] }): Promise<TradeObservation>;
}

/** Safe default: no calls, no credentials and no assertion about Steam trades. */
export class UnavailableSteamObserver implements SteamObserver {
  private readonly now: () => Date;
  constructor(now: () => Date = () => new Date()) { this.now = now; }
  async capabilities(): Promise<SteamCapabilities> {
    return { identity: false, inventory: false, offerStatus: false, tradeHistory: false, initiator: false };
  }
  private unavailable(): UnavailableEvidence {
    return { verification: 'UNAVAILABLE', reason: 'NOT_AUTHORIZED', observedAt: this.now().toISOString() };
  }
  async inventory(_input: { steamId: SteamID64; cursor?: string }): Promise<UnavailableEvidence> {
    return this.unavailable();
  }
  async observeOffer(_input: { offerId: SteamOfferID; participants: readonly string[] }): Promise<UnavailableEvidence> {
    return this.unavailable();
  }
  async observeTrade(_input: { tradeId: SteamTradeID; participants: readonly string[] }): Promise<UnavailableEvidence> {
    return this.unavailable();
  }
}

export interface AgreementSnapshot {
  readonly offerId: SteamOfferID;
  readonly senderSteamId64: SteamID64;
  readonly recipientSteamId64: SteamID64;
  readonly offeredAssets: readonly SteamAssetRef[];
  readonly requestedAssets: readonly SteamAssetRef[];
}

function assetKeys(assets: readonly SteamAssetRef[], owner: SteamID64): string[] | null {
  if (assets.length === 0) return null;
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const asset of assets) {
    if (asset.ownerSteamId64 !== owner || asset.appId !== 730 || !isSteamUint64(asset.contextId) ||
        !isSteamUint64(asset.assetId) || asset.amount !== 1) return null;
    const identity = `${asset.ownerSteamId64}:${asset.appId}:${asset.contextId}:${asset.assetId}`;
    if (seen.has(identity)) return null;
    seen.add(identity);
    keys.push(`${identity}:${asset.amount}`);
  }
  return keys.sort();
}

function sameAssets(a: readonly SteamAssetRef[], b: readonly SteamAssetRef[], owner: SteamID64): boolean {
  const left = assetKeys(a, owner);
  const right = assetKeys(b, owner);
  return left !== null && right !== null && left.length === right.length && left.every((value, i) => value === right[i]);
}

/**
 * Exact side-specific correlation for an already server-trusted observation.
 * This is not authorization or a state transition; caller must also enforce source grants,
 * timestamps, version/idempotency and evidence provenance. Never call with a client payload.
 */
export function offerMatchesAgreement(agreement: AgreementSnapshot, observation: OfferObservation): boolean {
  if (observation.verification !== 'AUTHORIZED_SOURCE') return false;
  const offer = observation.data;
  return isSteamUint64(agreement.offerId) && isSteamUint64(agreement.senderSteamId64) &&
    isSteamUint64(agreement.recipientSteamId64) && agreement.senderSteamId64 !== agreement.recipientSteamId64 &&
    agreement.offerId === offer.offerId && agreement.senderSteamId64 === offer.senderSteamId64 &&
    agreement.recipientSteamId64 === offer.recipientSteamId64 &&
    sameAssets(agreement.offeredAssets, offer.offeredAssets, agreement.senderSteamId64) &&
    sameAssets(agreement.requestedAssets, offer.requestedAssets, agreement.recipientSteamId64);
}
