/** Pure agreement domain; no inventory ownership, persistence or network access.
 * Callers must validate ownership, availability and reservations transactionally.
 * All offered/requested assets use the ORIGINAL initiator's perspective.
 */
export type TradeStatus =
  | 'SENT' | 'COUNTERED' | 'AGREED' | 'PENDING_ON_STEAM'
  | 'TRADE_PROTECTION' | 'FINAL' | 'WITHDRAWN' | 'DECLINED' | 'EXPIRED'
  | 'REVERSED' | 'MISMATCH' | 'CLOSED_UNVERIFIED' | 'SUPERSEDED';

export type Revision = {
  number: number;
  proposerId: string;
  offeredAssetIds: string[];
  requestedAssetIds: string[];
};

export type SteamOutcome = 'PENDING' | 'DECLINED' | 'CANCELED' | 'EXPIRED'
  | 'ACCEPTED' | 'FINALIZED' | 'REVERSED';

export type ClosureRequest = {requestedBy:string;requestedAt:string;canFinishAt:string};
export const CLOSURE_WAIT_MS = 48*60*60*1000;
export type Trade = {
  id: string;
  initiatorId: string;
  recipientId: string;
  status: TradeStatus;
  revision: Revision;
  version: number;
  acceptedRevision: number | null;
  steamOfferId?: string | null;
  protectedUntil?: string | null;
  steamVerification?: 'REPORTED' | 'VERIFIED';
  lastSteamObservationAt?: string | null;
  steamOutcome?: SteamOutcome;
  closureRequest?: ClosureRequest | null;
  /** S26-I: who took the job of sending the offer on Steam, and since when. Null: nobody yet. */
  senderId?: string | null;
  senderAt?: string | null;
};
/** Whoever has to send it: the one who took it or, until then, who made the offer. */
export const steamSender = (trade: Pick<Trade, 'initiatorId' | 'senderId'>): string => trade.senderId ?? trade.initiatorId;

export class DomainError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, message: string, status = 422) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.status = status;
  }
}

export type CreateTradeInput = {
  id: string;
  initiatorId: string;
  recipientId: string;
  offeredAssetIds: string[];
  requestedAssetIds: string[];
};

const OPEN: readonly TradeStatus[] = ['SENT', 'COUNTERED'];
const MAX_UINT64 = 18446744073709551615n;
const PROTECTION_MILLIS = 7 * 24 * 60 * 60 * 1000;

function isIdentifier(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.trim() === value;
}

function isOfferId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,19}$/.test(value) && BigInt(value) <= MAX_UINT64;
}

function validateAssets(offered: string[], requested: string[]): void {
  if (!Array.isArray(offered) || !Array.isArray(requested) || !offered.length || !requested.length) {
    throw new DomainError('EMPTY_OFFER', 'Both sides must include at least one asset.');
  }
  const all = [...offered, ...requested];
  if (!all.every(isIdentifier)) throw new DomainError('INVALID_ASSET_ID', 'Asset identifiers must be nonempty strings.');
  if (new Set(all).size !== all.length) throw new DomainError('DUPLICATE_ASSET', 'An asset cannot be listed more than once.');
}

export function assertParticipant(trade: Trade, actorId: string): void {
  if (actorId !== trade.initiatorId && actorId !== trade.recipientId) {
    throw new DomainError('NOT_PARTICIPANT', 'Only participants can access this trade.', 403);
  }
}

function assertVersion(trade: Trade, expectedVersion: number): void {
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion !== trade.version) {
    throw new DomainError('VERSION_CONFLICT', 'Trade changed. Reload the current revision.', 409);
  }
}

function assertStatus(trade: Trade, allowed: readonly TradeStatus[]): void {
  if (!allowed.includes(trade.status)) {
    throw new DomainError('INVALID_TRADE_STATUS', `Action is not allowed in ${trade.status}.`, 409);
  }
}

function assertAction(trade: Trade, actorId: string, expectedVersion: number, allowed: readonly TradeStatus[]): void {
  assertParticipant(trade, actorId);
  assertVersion(trade, expectedVersion);
  assertStatus(trade, allowed);
}

function next(trade: Trade, change: Partial<Trade>): Trade {
  const revision = change.revision ?? trade.revision;
  return {
    ...trade, ...change,
    revision: { ...revision, offeredAssetIds: [...revision.offeredAssetIds], requestedAssetIds: [...revision.requestedAssetIds] },
    version: trade.version + 1,
  };
}

/** A sent revision is implicitly approved by its proposer; the other participant may accept. */
export function createTrade(input: CreateTradeInput): Trade {
  const { id, initiatorId, recipientId, offeredAssetIds, requestedAssetIds } = input;
  if (![id, initiatorId, recipientId].every(isIdentifier)) {
    throw new DomainError('INVALID_IDENTIFIER', 'Trade and participant identifiers must be nonempty strings.');
  }
  if (initiatorId === recipientId) throw new DomainError('SELF_TRADE', 'Participants must be distinct.');
  validateAssets(offeredAssetIds, requestedAssetIds);
  return {
    id, initiatorId, recipientId, status: 'SENT', version: 1, acceptedRevision: null,
    revision: { number: 1, proposerId: initiatorId, offeredAssetIds: [...offeredAssetIds], requestedAssetIds: [...requestedAssetIds] },
  };
}

/** Revisions always follow the initiator perspective, regardless of who proposes.
 * Calling this from AGREED explicitly reopens the agreement. The repository must atomically
 * release the old revision's in-platform reservations when doing so.
 */
export function reviseTrade(trade: Trade, actorId: string, expectedVersion: number,
  offeredAssetIds: string[], requestedAssetIds: string[]): Trade {
  assertAction(trade, actorId, expectedVersion, [...OPEN, 'AGREED']);
  if(trade.closureRequest)throw new DomainError('CLOSURE_PENDING','Withdraw the closure request before reopening.',409);
  validateAssets(offeredAssetIds, requestedAssetIds);
  return next(trade, {
    status: 'COUNTERED', acceptedRevision: null, senderId: null, senderAt: null,
    revision: { number: trade.revision.number + 1, proposerId: actorId, offeredAssetIds, requestedAssetIds },
  });
}

export function acceptTrade(trade: Trade, actorId: string, expectedVersion: number): Trade {
  assertAction(trade, actorId, expectedVersion, OPEN);
  if (actorId === trade.revision.proposerId) {
    throw new DomainError('PROPOSER_CANNOT_ACCEPT', 'Only the other participant can accept this revision.', 409);
  }
  return next(trade, { status: 'AGREED', acceptedRevision: trade.revision.number });
}

export function declineTrade(trade: Trade, actorId: string, expectedVersion: number): Trade {
  assertAction(trade, actorId, expectedVersion, OPEN);
  if (actorId === trade.revision.proposerId) {
    throw new DomainError('PROPOSER_CANNOT_DECLINE', 'The proposer can withdraw the offer instead.', 409);
  }
  return next(trade, { status: 'DECLINED' });
}

export function withdrawTrade(trade: Trade, actorId: string, expectedVersion: number): Trade {
  assertAction(trade, actorId, expectedVersion, OPEN);
  if (actorId !== trade.revision.proposerId) {
    throw new DomainError('ONLY_PROPOSER_CAN_WITHDRAW', 'Only the proposer can withdraw this revision.', 409);
  }
  return next(trade, { status: 'WITHDRAWN' });
}

/** A user submits a reported offer identifier, not evidence that Steam received or accepted it.
 * S26-I: either participant can have sent it; reporting it says who did.
 */
export function linkSteamOffer(trade: Trade, actorId: string, expectedVersion: number, offerId: string): Trade {
  assertAction(trade, actorId, expectedVersion, ['AGREED']);
  if(trade.closureRequest)throw new DomainError('CLOSURE_PENDING','Withdraw the closure request before reporting an offer.',409);
  if (trade.acceptedRevision !== trade.revision.number) throw new DomainError('AGREEMENT_REQUIRED', 'The current revision must be agreed.', 409);
  if (!isOfferId(offerId)) throw new DomainError('INVALID_STEAM_OFFER_ID', 'Steam offer ID must be a positive uint64 decimal string.');
  return next(trade, { status: 'PENDING_ON_STEAM', steamOfferId: offerId, steamVerification: 'REPORTED', ...(steamSender(trade) === actorId ? {} : { senderId: actorId, senderAt: null }) });
}

/** S26-I: either of the two takes the job of sending the agreed offer. The first to open it on Steam, or the other one later. */
export function takeSending(trade: Trade, actorId: string, now: string): Trade {
  assertAction(trade, actorId, trade.version, ['AGREED']);
  if (trade.closureRequest) throw new DomainError('CLOSURE_PENDING', 'Withdraw the closure request before sending the offer.', 409);
  if (trade.acceptedRevision !== trade.revision.number) throw new DomainError('AGREEMENT_REQUIRED', 'The current revision must be agreed.', 409);
  if (trade.senderId === actorId) return trade;
  return next(trade, { senderId: actorId, senderAt: now });
}

/** Internal action: another agreement reserved an asset in this open revision. */
export function supersedeTrade(trade: Trade, expectedVersion: number): Trade {
  assertVersion(trade, expectedVersion);
  assertStatus(trade, OPEN);
  return next(trade, { status: 'SUPERSEDED' });
}

/** Internal scheduling action. Elapsed web deadline is NOT a Steam expiry. */
export function expireOffer(trade: Trade, expectedVersion: number): Trade {
  assertVersion(trade, expectedVersion);
  assertStatus(trade, OPEN);
  return next(trade, { status: 'EXPIRED' });
}

/** Internal closure action after the web expiry/consent policy has been evaluated.
 * Never marks a Steam decline or completion. */
export function closeUnverifiedTrade(trade: Trade, expectedVersion: number): Trade {
  assertVersion(trade, expectedVersion);
  assertStatus(trade, ['AGREED', 'PENDING_ON_STEAM']);
  if (trade.steamVerification === 'VERIFIED') {
    throw new DomainError('VERIFIED_TRADE_CANNOT_CLOSE_UNVERIFIED', 'A verified Steam trade requires reconciliation.', 409);
  }
  return next(trade, { status: 'CLOSED_UNVERIFIED',closureRequest:null });
}

/** A request/confirmation only closes SkinTandem, never proves cancellation on Steam.
 * The application must obtain explicit no-open-offer attestation and supply its own clock.
 */
function assertClosureEligible(trade:Trade,actor:string,version:number){
  assertAction(trade,actor,version,['AGREED','PENDING_ON_STEAM']);
  if(trade.steamVerification==='VERIFIED')throw new DomainError('VERIFIED_TRADE_CANNOT_CLOSE_UNVERIFIED','A verified Steam trade requires reconciliation.',409);
}
export function requestUnverifiedClosure(trade:Trade,actor:string,version:number,now:string):Trade{
  assertClosureEligible(trade,actor,version);
  if(trade.closureRequest)throw new DomainError('CLOSURE_PENDING','A closure request already exists.',409);
  const started=time(now);if(started===undefined)throw new DomainError('INVALID_CLOCK','Closure clock invalid.',500);
  return next(trade,{closureRequest:{requestedBy:actor,requestedAt:new Date(started).toISOString(),canFinishAt:new Date(started+CLOSURE_WAIT_MS).toISOString()}});
}
export function withdrawUnverifiedClosure(trade:Trade,actor:string,version:number):Trade{
  assertClosureEligible(trade,actor,version);
  if(!trade.closureRequest||trade.closureRequest.requestedBy!==actor)throw new DomainError('CLOSURE_NOT_REQUESTER','Only the closure requester can withdraw it.',409);
  return next(trade,{closureRequest:null});
}
export function confirmUnverifiedClosure(trade:Trade,actor:string,version:number,now:string):Trade{
  assertClosureEligible(trade,actor,version);
  const request=trade.closureRequest;
  if(!request)throw new DomainError('CLOSURE_NOT_REQUESTED','Request closure first.',409);
  const current=time(now),deadline=time(request.canFinishAt);
  if(current===undefined||deadline===undefined)throw new DomainError('INVALID_CLOCK','Closure clock invalid.',500);
  if(actor===request.requestedBy&&current<deadline)throw new DomainError('CLOSURE_WAITING','Wait for the other trader or the closure deadline.',409);
  return closeUnverifiedTrade(trade,version);
}

/** The trusted adapter must correlate original asset IDs/sides and users before invoking domain.
 * Do not deserialize this as a user-supplied endpoint body. `source` is provenance assigned by
 * the backend, not a credential and not proof by itself. `observedAt` is the authoritative UTC
 * observation timestamp. An ACCEPTED observation must include verified `completedAt`.
 */
export type SteamObservation = {
  source: 'AUTHORIZED_SOURCE' | 'USER_REPORTED' | 'UNAVAILABLE';
  observedAt: string;
  offerId: string;
  initiatorId: string;
  recipientId: string;
  offeredAssetIds: string[];
  requestedAssetIds: string[];
  outcome: SteamOutcome;
  completedAt?: string;
};

const utcDatePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
function time(value: string | null | undefined): number | undefined {
  if (!value || !utcDatePattern.test(value)) return undefined;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return undefined;
  // Date.parse may normalize an impossible calendar date; reject that ambiguity.
  const canonical = new Date(ms).toISOString();
  if (value.slice(0, 19) !== canonical.slice(0, 19)) return undefined;
  return ms;
}

function equalAssetSets(a: string[], b: string[]): boolean {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  if (new Set(a).size !== a.length || new Set(b).size !== b.length) return false;
  const set = new Set(a);
  return b.every(id => set.has(id));
}

/** Apply an observation from a trusted source. Unavailable, reported, unrelated, stale or
 * inadmissible observations leave the trade untouched; audit/logging of those observations is
 * the caller's responsibility. A verified mismatch blocks the agreement pending review, never
 * interprets another trade as this trade. Optimistic locking still applies to every write.
 */
export function applySteamObservation(trade: Trade, expectedVersion: number, observation: SteamObservation): Trade {
  assertVersion(trade, expectedVersion);
  if (trade.status !== 'PENDING_ON_STEAM' && trade.status !== 'TRADE_PROTECTION') return trade;
  if (observation.source !== 'AUTHORIZED_SOURCE' || !trade.steamOfferId ||
      observation.offerId !== trade.steamOfferId || observation.initiatorId !== trade.initiatorId ||
      observation.recipientId !== trade.recipientId || trade.acceptedRevision !== trade.revision.number) return trade;
  const observed = time(observation.observedAt);
  const previous = time(trade.lastSteamObservationAt);
  if (observed === undefined || (previous !== undefined && observed <= previous)) return trade;

  const matches = equalAssetSets(trade.revision.offeredAssetIds, observation.offeredAssetIds) &&
    equalAssetSets(trade.revision.requestedAssetIds, observation.requestedAssetIds);
  const metadata: Partial<Trade> = {
    closureRequest:null,steamVerification: 'VERIFIED', lastSteamObservationAt: new Date(observed).toISOString(), steamOutcome: observation.outcome,
  };
  if (!matches) {
    // Later observations need original identifiers because they can change in Steam transfers.
    // A conflicting protected snapshot requires review outside this domain, not automatic rollback.
    return trade.status === 'PENDING_ON_STEAM' ? next(trade, {
      status: 'MISMATCH', closureRequest:null,steamVerification: 'VERIFIED', lastSteamObservationAt: metadata.lastSteamObservationAt,
      // Do not attribute the outcome of an asset-mismatched Steam offer to the agreement.
      steamOutcome: undefined,
    }) : trade;
  }
  if (trade.status === 'PENDING_ON_STEAM') {
    switch (observation.outcome) {
      case 'PENDING': return next(trade, metadata);
      case 'DECLINED': return next(trade, { ...metadata, status: 'DECLINED' });
      case 'CANCELED': return next(trade, { ...metadata, status: 'WITHDRAWN' });
      case 'EXPIRED': return next(trade, { ...metadata, status: 'EXPIRED' });
      case 'ACCEPTED': {
        const completed = time(observation.completedAt);
        if (completed === undefined || completed > observed) return trade;
        return next(trade, { ...metadata, status: 'TRADE_PROTECTION', protectedUntil: new Date(completed + PROTECTION_MILLIS).toISOString() });
      }
      default: return trade;
    }
  }
  // Protected trades cannot go back to pending or be declined. No clock-only finalization.
  if (observation.outcome === 'REVERSED') return next(trade, { ...metadata, status: 'REVERSED' });
  const protectedUntil = time(trade.protectedUntil);
  if (observation.outcome === 'FINALIZED' && protectedUntil !== undefined && observed >= protectedUntil) {
    return next(trade, { ...metadata, status: 'FINAL' });
  }
  return trade;
}
