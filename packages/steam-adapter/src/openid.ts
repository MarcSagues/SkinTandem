/**
 * Steam OpenID 2.0 boundary. Parsing an assertion is NOT verification.
 * No network, signature implementation, discovery bypass, or live identity here.
 */
export const STEAM_OPENID_ENDPOINT = 'https://steamcommunity.com/openid/login';
const OPENID_NS = 'http://specs.openid.net/auth/2.0';
const IDENTIFIER_SELECT = `${OPENID_NS}/identifier_select`;
const PUBLIC_INDIVIDUAL_ID_BASE = 76_561_197_960_265_728n;
const MAX_ACCOUNT_ID = 4_294_967_295n;
const MAX_CALLBACK_LENGTH = 8192;
const NONCE_MAX_AGE_MS = 5 * 60 * 1000;
const NONCE_MAX_FUTURE_MS = 60 * 1000;

export interface SteamOpenIdConfig {
  /** Registered canonical HTTPS origin; never derive from a public HTTP Host header. */
  readonly realm: string;
  /** Registered absolute HTTPS callback with no query or fragment. */
  readonly callbackUrl: string;
}

/** Secret-bearing callback/state/signature context; never include in responses or logs. */
export interface SteamOpenIdPreflight {
  readonly steamId64: string;
  readonly claimedId: string;
  readonly responseNonce: string;
  readonly returnTo: string;
  readonly callbackUrl: string;
  readonly endpoint: typeof STEAM_OPENID_ENDPOINT;
  /** The exact openid.* fields received, for direct verification with the provider. Secret-bearing. */
  readonly openIdParams: ReadonlyArray<readonly [string, string]>;
}

export type SteamAssertionVerification =
  | { readonly verification: 'VERIFIED'; readonly steamId64: string }
  | { readonly verification: 'SIMULATED'; readonly steamId64: string }
  | { readonly verification: 'UNAVAILABLE' }
  | { readonly verification: 'REJECTED' };

/**
 * Trusted, server-injected provider. A VERIFIED result MUST represent successful
 * OpenID 2.0 signature verification and discovery validation for this exact
 * assertion, with a restricted outbound network policy and TLS validation.
 * Never instantiate from a client's claim or treat preflight as verification.
 * The caller must enforce browser-bound state and atomic nonce replay protection.
 */
export interface SteamAssertionVerifier {
  verify(input: SteamOpenIdPreflight): Promise<SteamAssertionVerification>;
}

/** Internal-only evidence: returnTo contains the login state; do not expose or log. */
interface EvidenceDetails {
  readonly steamId64: string;
  readonly responseNonce: string;
  readonly returnTo: string;
}

export type SteamOpenIdEvidence =
  | ({ readonly verification: 'VERIFIED' } & EvidenceDetails)
  | ({ readonly verification: 'SIMULATED' } & EvidenceDetails)
  | { readonly verification: 'UNAVAILABLE' }
  | { readonly verification: 'REJECTED' };

/** The current safe default, independent of any configuration or user input. */
export class UnavailableSteamAssertionVerifier implements SteamAssertionVerifier {
  async verify(_input: SteamOpenIdPreflight): Promise<SteamAssertionVerification> {
    return { verification: 'UNAVAILABLE' };
  }
}

function invalidConfig(): never { throw new Error('Invalid Steam OpenID configuration'); }
function invalidState(): never { throw new Error('Invalid Steam OpenID state'); }
function invalidCallback(): never { throw new Error('Invalid Steam OpenID callback'); }

function validateConfig(config: SteamOpenIdConfig): { realm: string; callbackUrl: string } {
  let realm: URL;
  let callback: URL;
  try {
    realm = new URL(config.realm);
    callback = new URL(config.callbackUrl);
  } catch { return invalidConfig(); }
  if (realm.protocol !== 'https:' || realm.username || realm.password || realm.port ||
      (config.realm !== realm.origin && config.realm !== `${realm.origin}/`) ||
      realm.hostname.includes('*') ||
      callback.protocol !== 'https:' || callback.origin !== realm.origin ||
      callback.username || callback.password || callback.port ||
      callback.href !== config.callbackUrl || /[?#]/.test(config.callbackUrl) || callback.search || callback.hash ||
      !/^\/[A-Za-z0-9._~/-]+$/.test(callback.pathname) || callback.pathname.includes('//')) {
    return invalidConfig();
  }
  return { realm: `${realm.origin}/`, callbackUrl: callback.href };
}

function isCanonicalState(state: string): boolean {
  return typeof state === 'string' && /^[A-Za-z0-9_-]{43}$/.test(state) &&
    Buffer.from(state, 'base64url').length === 32 && Buffer.from(state, 'base64url').toString('base64url') === state;
}

export function steamOpenIdReturnTo(config: SteamOpenIdConfig, state: string): string {
  const { callbackUrl } = validateConfig(config);
  if (!isCanonicalState(state)) return invalidState();
  const returnTo = new URL(callbackUrl);
  returnTo.searchParams.set('state', state);
  return returnTo.href;
}

/** Browser destination is an exact fixed provider endpoint. No credentials or secret keys. */
export function buildSteamOpenIdRedirect(config: SteamOpenIdConfig, state: string): string {
  const { realm } = validateConfig(config);
  const returnTo = steamOpenIdReturnTo(config, state);
  const login = new URL(STEAM_OPENID_ENDPOINT);
  login.search = new URLSearchParams({
    'openid.ns': OPENID_NS,
    'openid.mode': 'checkid_setup',
    'openid.identity': IDENTIFIER_SELECT,
    'openid.claimed_id': IDENTIFIER_SELECT,
    'openid.return_to': returnTo,
    'openid.realm': realm,
  }).toString();
  return login.href;
}

const REQUIRED_SIGNED_FIELDS = ['op_endpoint', 'return_to', 'response_nonce', 'assoc_handle', 'claimed_id', 'identity'];
// Steam signs `signed` itself: its real list is signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle.
// OpenID 2.0 §10.1 allows signing keys beyond the mandatory ones.
const ALLOWED_SIGNED_FIELDS = new Set([...REQUIRED_SIGNED_FIELDS, 'ns', 'mode', 'invalidate_handle', 'signed']);
const REQUIRED_PARAMS = ['state', 'openid.ns', 'openid.mode', 'openid.op_endpoint', 'openid.claimed_id',
  'openid.identity', 'openid.return_to', 'openid.response_nonce', 'openid.assoc_handle', 'openid.signed', 'openid.sig'];
const ALLOWED_PARAMS = new Set([...REQUIRED_PARAMS, 'openid.invalidate_handle']);

/** Parse once with strict raw key syntax, no duplicates or permissive URL normalization. */
function callbackParams(callbackUrl: string, registeredCallback: string): ReadonlyMap<string, string> {
  if (typeof callbackUrl !== 'string' || callbackUrl.length > MAX_CALLBACK_LENGTH ||
      /[^\x21-\x7e]/.test(callbackUrl) || callbackUrl.includes('#') ||
      !callbackUrl.startsWith(`${registeredCallback}?`)) return invalidCallback();
  const entries = callbackUrl.slice(registeredCallback.length + 1).split('&');
  if (entries.length < REQUIRED_PARAMS.length || entries.length > ALLOWED_PARAMS.size) return invalidCallback();
  const params = new Map<string, string>();
  for (const entry of entries) {
    const eq = entry.indexOf('=');
    if (eq <= 0) return invalidCallback();
    const key = entry.slice(0, eq);
    if (!ALLOWED_PARAMS.has(key) || params.has(key)) return invalidCallback();
    let value: string;
    try { value = decodeURIComponent(entry.slice(eq + 1).replace(/\+/g, ' ')); }
    catch { return invalidCallback(); }
    if (!value || /[^\x21-\x7e]/.test(value)) return invalidCallback();
    params.set(key, value);
  }
  for (const key of REQUIRED_PARAMS) if (!params.has(key)) return invalidCallback();
  return params;
}

function canonicalSteamId(claimedId: string): string {
  // Valve documents both http and https forms of the identity. Never request a
  // URL here; even accepted identities do not authorize discovery over HTTP.
  const match = /^https?:\/\/steamcommunity\.com\/openid\/id\/([1-9][0-9]{16})$/.exec(claimedId);
  if (!match?.[1]) return invalidCallback();
  const steamId64 = match[1];
  const accountId = BigInt(steamId64) - PUBLIC_INDIVIDUAL_ID_BASE;
  if (accountId < 1n || accountId > MAX_ACCOUNT_ID) return invalidCallback();
  return steamId64;
}

function checkNonce(nonce: string, now: Date): void {
  // Require UTC-second format and a nonempty printable nonce suffix. Freshness
  // alone is insufficient: downstream storage MUST atomically reject nonce reuse.
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)[!-~]+$/.exec(nonce);
  if (!match?.[1] || nonce.length > 255) return invalidCallback();
  const millis = Date.parse(match[1]);
  if (!Number.isFinite(millis) || !Number.isFinite(now.getTime()) ||
      new Date(millis).toISOString() !== `${match[1].slice(0, -1)}.000Z` ||
      now.getTime() - millis > NONCE_MAX_AGE_MS || millis - now.getTime() > NONCE_MAX_FUTURE_MS) return invalidCallback();
}

function checkSignedFields(params: ReadonlyMap<string, string>): void {
  const fields = params.get('openid.signed')!.split(',');
  const unique = new Set(fields);
  if (fields.length !== unique.size ||
      REQUIRED_SIGNED_FIELDS.some((field) => !unique.has(field)) ||
      fields.some((field) => !ALLOWED_SIGNED_FIELDS.has(field) || !params.has(`openid.${field}`))) return invalidCallback();
  if (params.get('openid.assoc_handle')!.length > 255 || (params.get('openid.invalidate_handle')?.length ?? 0) > 255) return invalidCallback();
  // Validate encoding, NOT signature authenticity. No custom signature crypto.
  const sig = params.get('openid.sig')!;
  if (sig.length > 512 || !/^[A-Za-z0-9+/]+={0,2}$/.test(sig) || Buffer.from(sig, 'base64').toString('base64') !== sig) return invalidCallback();
}

/** Preflight rejects malformed assertions before an internal verifier can be invoked. */
export function preflightSteamOpenIdCallback(config: SteamOpenIdConfig, state: string,
    callbackUrl: string, now: Date = new Date()): SteamOpenIdPreflight {
  const returnTo = steamOpenIdReturnTo(config, state);
  const params = callbackParams(callbackUrl, config.callbackUrl);
  const claimedId = params.get('openid.claimed_id')!;
  const responseNonce = params.get('openid.response_nonce')!;
  if (params.get('state') !== state || params.get('openid.ns') !== OPENID_NS ||
      params.get('openid.mode') !== 'id_res' || params.get('openid.op_endpoint') !== STEAM_OPENID_ENDPOINT ||
      params.get('openid.return_to') !== returnTo || params.get('openid.identity') !== claimedId) return invalidCallback();
  const steamId64 = canonicalSteamId(claimedId);
  checkNonce(responseNonce, now);
  checkSignedFields(params);
  const openIdParams = Object.freeze([...params].filter(([key]) => key.startsWith('openid.')).map(([k, v]) => Object.freeze([k, v] as const)));
  return Object.freeze({ steamId64, claimedId, responseNonce, returnTo, callbackUrl, endpoint: STEAM_OPENID_ENDPOINT, openIdParams });
}

/**
 * Safe outcome wrapper: invalid input never reaches a verifier; errors leak no
 * assertion, state or signature. Successful evidence is scoped to the exact ID.
 * Browser-bound state consumption and persistent replay protection are separate
 * mandatory checks performed by the caller before establishing an identity.
 */
export async function verifySteamOpenIdCallback(config: SteamOpenIdConfig, state: string,
    callbackUrl: string, verifier: SteamAssertionVerifier, now: Date = new Date()): Promise<SteamOpenIdEvidence> {
  let assertion: SteamOpenIdPreflight;
  try { assertion = preflightSteamOpenIdCallback(config, state, callbackUrl, now); }
  catch { return { verification: 'REJECTED' }; }
  try {
    const result = await verifier.verify(assertion);
    if (result.verification === 'REJECTED') return { verification: 'REJECTED' };
    if (result.verification === 'UNAVAILABLE') return { verification: 'UNAVAILABLE' };
    if ((result.verification !== 'VERIFIED' && result.verification !== 'SIMULATED') ||
        result.steamId64 !== assertion.steamId64) return { verification: 'REJECTED' };
    const details = { steamId64: assertion.steamId64, responseNonce: assertion.responseNonce, returnTo: assertion.returnTo };
    return result.verification === 'VERIFIED'
      ? Object.freeze({ verification: 'VERIFIED', ...details })
      : Object.freeze({ verification: 'SIMULATED', ...details });
  } catch { return { verification: 'UNAVAILABLE' }; }
}


export type ProviderFetch = (url: string, init: { method: 'POST'; headers: Record<string, string>; body: string; redirect: 'manual'; signal: AbortSignal }) => Promise<{ status: number; headers: { get(name: string): string | null }; text(): Promise<string> }>;

const MAX_PROVIDER_RESPONSE = 4096;

/**
 * Real verifier: OpenID 2.0 direct verification (spec §11.4.2). The provider itself checks the signature
 * of this exact assertion, so SkinTandem implements no signature crypto. Egress policy:
 * - only the fixed, documented endpoint (no discovery from the claimed_id, no alternate hosts);
 * - HTTPS with the runtime's default certificate validation; redirects are not followed;
 * - bounded time and response size; anything unexpected is UNAVAILABLE, never VERIFIED.
 * The caller still enforces the browser-bound challenge and atomic nonce replay protection.
 */
export class SteamDirectVerifier implements SteamAssertionVerifier {
  constructor(private readonly fetchImpl: ProviderFetch = fetch as unknown as ProviderFetch, private readonly timeoutMs = 5000) {}

  async verify(input: SteamOpenIdPreflight): Promise<SteamAssertionVerification> {
    if (input.endpoint !== STEAM_OPENID_ENDPOINT) return { verification: 'REJECTED' };
    const body = new URLSearchParams();
    for (const [key, value] of input.openIdParams) body.append(key, key === 'openid.mode' ? 'check_authentication' : value);
    if (body.get('openid.mode') !== 'check_authentication' || body.get('openid.claimed_id') !== input.claimedId) return { verification: 'REJECTED' };
    let status: number, text: string;
    // Own timer (not AbortSignal.timeout): it is cleared on every path and always fires, even when idle.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Steam verification timed out')), this.timeoutMs);
    try {
      const res = await this.fetchImpl(STEAM_OPENID_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'text/plain' },
        body: body.toString(),
        redirect: 'manual',
        signal: controller.signal,
      });
      status = res.status;
      const length = Number(res.headers.get('content-length') ?? '0');
      if (length > MAX_PROVIDER_RESPONSE) return { verification: 'UNAVAILABLE' };
      text = await res.text();
    } catch { return { verification: 'UNAVAILABLE' }; }
    finally { clearTimeout(timer); }
    if (status !== 200 || text.length > MAX_PROVIDER_RESPONSE) return { verification: 'UNAVAILABLE' };
    // Key-Value form: one "key:value" per line. Require the OpenID 2.0 namespace and an explicit verdict.
    const fields = new Map<string, string>();
    for (const line of text.split('\n')) {
      if (!line) continue;
      const i = line.indexOf(':');
      if (i <= 0) return { verification: 'UNAVAILABLE' };
      const key = line.slice(0, i), value = line.slice(i + 1).trim();
      if (fields.has(key)) return { verification: 'UNAVAILABLE' };
      fields.set(key, value);
    }
    if (fields.get('ns') !== OPENID_NS) return { verification: 'UNAVAILABLE' };
    if (fields.get('is_valid') === 'true') return { verification: 'VERIFIED', steamId64: input.steamId64 };
    if (fields.get('is_valid') === 'false') return { verification: 'REJECTED' };
    return { verification: 'UNAVAILABLE' };
  }
}
