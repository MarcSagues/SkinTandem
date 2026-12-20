/**
 * Internal pricing boundary. Prices are estimates in EUR cents, not exchange
 * balances, bids, guarantees, or permission to operate on an external source.
 * The generic batch contract is retained for future exact-variant providers; Skinport bulk catalog ingestion is a separate adapter in skinport.ts.
 */
export type PriceVerification = 'SIMULATED' | 'AUTHORIZED_SOURCE';
export interface PriceKey {
  readonly catalogKey: string;
  readonly wear: string;
  readonly phase: string | null;
}
export interface PriceQuote {
  readonly key: PriceKey;
  readonly priceMinor: number;
  readonly currency: 'EUR';
  /** Plain source label, never a URL, secret, or markup. */
  readonly source: string;
  readonly observedAt: string;
  readonly verification: PriceVerification;
}
export type PriceProviderUnavailable = 'NOT_AUTHORIZED' | 'PROVIDER_UNAVAILABLE' | 'RATE_LIMITED' | 'UNSUPPORTED';
export type PriceUnavailableReason = PriceProviderUnavailable | 'MISSING_QUOTE' | 'DUPLICATE_QUOTE' |
  'INVALID_QUOTE' | 'STALE_QUOTE' | 'FUTURE_QUOTE' | 'MODE_MISMATCH';
export type PriceResult =
  | { readonly status: 'AVAILABLE'; readonly key: PriceKey; readonly quote: PriceQuote }
  | { readonly status: 'UNAVAILABLE'; readonly key: PriceKey; readonly reason: PriceUnavailableReason };
/** Server-injected adapter only: provenance cannot come from an HTTP client. */
export interface PriceProvider {
  quotes(keys: readonly PriceKey[]): Promise<readonly PriceQuote[] | { readonly status: 'UNAVAILABLE'; readonly reason: PriceProviderUnavailable }>;
}
export const MAX_PRICE_BATCH = 500;
export const MAX_PRICE_MINOR = 2_147_483_647; // fits the existing PostgreSQL INTEGER column
export const MAX_QUOTE_AGE_MS = 24 * 60 * 60 * 1000;
export const MAX_QUOTE_FUTURE_MS = 60 * 1000;

export class UnavailablePriceProvider implements PriceProvider {
  async quotes(_keys: readonly PriceKey[]): Promise<{status:'UNAVAILABLE';reason:'NOT_AUTHORIZED'}> {
    return { status: 'UNAVAILABLE', reason: 'NOT_AUTHORIZED' };
  }
}
const wears = new Set(['FN', 'MW', 'FT', 'WW', 'BS']);
const phases = new Set(['Phase 1', 'Phase 2', 'Phase 3', 'Phase 4', 'Ruby', 'Sapphire', 'Black Pearl', 'Emerald']);
const providerReasons = new Set<PriceProviderUnavailable>(['NOT_AUTHORIZED', 'PROVIDER_UNAVAILABLE', 'RATE_LIMITED', 'UNSUPPORTED']);
const record = (input: unknown): input is Record<string, unknown> => typeof input === 'object' && input !== null && !Array.isArray(input);
function validKey(input: unknown): input is PriceKey {
  if (!record(input)) return false;
  return typeof input.catalogKey === 'string' && /^[a-z0-9][a-z0-9_-]{0,119}$/.test(input.catalogKey) &&
    typeof input.wear === 'string' && wears.has(input.wear) &&
    (input.phase === null || (typeof input.phase === 'string' && phases.has(input.phase)));
}
function cloneKey(input: PriceKey): PriceKey {
  return Object.freeze({ catalogKey: input.catalogKey, wear: input.wear, phase: input.phase });
}
/** Exact variant identity: no phase/wear normalization or cross-variant fallback. */
export function priceKeyId(key: PriceKey): string {
  if (!validKey(key)) throw new RangeError('Invalid price key');
  return JSON.stringify([key.catalogKey, key.wear, key.phase]);
}
function observedMillis(value: unknown): number | undefined {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return undefined;
  const millis = Date.parse(value);
  if (!Number.isFinite(millis)) return undefined;
  const canonical = value.length === 20 ? `${value.slice(0, -1)}.000Z` : value;
  // Date.parse may normalize impossible dates (for example February 30).
  return new Date(millis).toISOString() === canonical ? millis : undefined;
}
function unavailable(key: PriceKey, reason: PriceUnavailableReason): PriceResult {
  return { status: 'UNAVAILABLE', key, reason };
}
function validateQuote(input: Record<string, unknown>, key: PriceKey, mode: PriceVerification, nowMillis: number): PriceResult {
  if (input.verification !== 'SIMULATED' && input.verification !== 'AUTHORIZED_SOURCE') return unavailable(key, 'INVALID_QUOTE');
  if (input.verification !== mode) return unavailable(key, 'MODE_MISMATCH');
  if (typeof input.priceMinor !== 'number' || !Number.isInteger(input.priceMinor) || input.priceMinor <= 0 ||
    input.priceMinor > MAX_PRICE_MINOR || input.currency !== 'EUR' || typeof input.source !== 'string' ||
    !/^[a-zA-Z0-9][a-zA-Z0-9 ._()-]{0,79}$/.test(input.source) || input.source.trim() !== input.source) {
    return unavailable(key, 'INVALID_QUOTE');
  }
  const observed = observedMillis(input.observedAt);
  if (observed === undefined) return unavailable(key, 'INVALID_QUOTE');
  if (observed > nowMillis + MAX_QUOTE_FUTURE_MS) return unavailable(key, 'FUTURE_QUOTE');
  if (observed < nowMillis - MAX_QUOTE_AGE_MS) return unavailable(key, 'STALE_QUOTE');
  // Copy only the validated fields. Never expose a raw supplier response or any other metadata.
  const quote: PriceQuote = Object.freeze({key, priceMinor: input.priceMinor, currency:'EUR', source:input.source,
    observedAt: new Date(observed).toISOString(), verification:mode});
  return {status:'AVAILABLE',key,quote};
}
/**
 * Validate one bounded batch from a trusted, server-selected provider.
 * Duplicate requested variants are common in an inventory: send each variant
 * once, and return one result per input key in the original order. Missing,
 * stale, invalid, duplicated or unauthorized data remains explicitly unknown.
 * Unrequested or unidentified response entries fail the batch closed.
 */
export async function quoteBatch(provider: PriceProvider, keys: readonly PriceKey[], mode: PriceVerification, now: Date = new Date()): Promise<PriceResult[]> {
  if (!Array.isArray(keys) || keys.length > MAX_PRICE_BATCH) throw new RangeError('Invalid price batch size');
  if (mode !== 'SIMULATED' && mode !== 'AUTHORIZED_SOURCE') throw new RangeError('Invalid pricing mode');
  const time = now.getTime();
  if (!Number.isFinite(time)) throw new RangeError('Invalid pricing clock');
  // Validate all keys before calling a provider. Copy/freeze keys so an adapter cannot mutate the request.
  const requested = Array.from(keys, key => {
    if (!validKey(key)) throw new RangeError('Invalid price key');
    return cloneKey(key);
  });
  if (requested.length === 0) return [];
  const distinct = new Map(requested.map(key => [priceKeyId(key), key]));
  const allUnavailable = (reason: PriceUnavailableReason): PriceResult[] => requested.map(key => unavailable(key, reason));
  try {
    const response: unknown = await provider.quotes(Object.freeze([...distinct.values()]));
    if (!Array.isArray(response)) {
      if (record(response) && response.status === 'UNAVAILABLE' && typeof response.reason === 'string' && providerReasons.has(response.reason as PriceProviderUnavailable)) {
        return allUnavailable(response.reason as PriceProviderUnavailable);
      }
      return allUnavailable('INVALID_QUOTE');
    }
    if (response.length > MAX_PRICE_BATCH) return allUnavailable('INVALID_QUOTE');
    const results = new Map<string, PriceResult>();
    for (const raw of response) {
      if (!record(raw) || !validKey(raw.key)) return allUnavailable('INVALID_QUOTE');
      const id = priceKeyId(raw.key);
      const key = distinct.get(id);
      if (!key) return allUnavailable('INVALID_QUOTE');
      if (results.has(id)) results.set(id, unavailable(key, 'DUPLICATE_QUOTE'));
      else results.set(id, validateQuote(raw, key, mode, time));
    }
    return requested.map(key => results.get(priceKeyId(key)) ?? unavailable(key, 'MISSING_QUOTE'));
  } catch {
    // Provider failures, including malformed response behavior, must not leak URLs, credentials or internals.
    return allUnavailable('PROVIDER_UNAVAILABLE');
  }
}
