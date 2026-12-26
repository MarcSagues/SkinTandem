import { connect } from 'node:http2';
import { createPrivateKey, sign, type KeyObject } from 'node:crypto';

/** S26-AJ (ADR-020): the iPhone app is reached through Apple, with the key of Marc's developer account. */
export type AppleConfig = { keyBase64: string; keyId: string; teamId: string; topic: string };
export type AppleNews = { kind: string; tradeId: string | null };
export type AppleResult = 'sent' | 'gone' | 'failed';
export const APPLE_HOST = 'https://api.push.apple.com', APPLE_PATH = '/3/device/';
const DEVICE = /^[0-9a-f]{64,200}$/, TIMEOUT_MS = 10_000, TOKEN_MS = 40 * 60_000;
/** A device is kept like a browser: by the address where Apple takes its notices. */
export const appleDevice = (endpoint: string) => endpoint.startsWith(APPLE_HOST + APPLE_PATH) && DEVICE.test(endpoint.slice((APPLE_HOST + APPLE_PATH).length)) ? endpoint.slice((APPLE_HOST + APPLE_PATH).length) : null;

/** The kinds the app has a sentence for (apps/ios Localizable.xcstrings, same words as sw.js). The rest say "You have news". */
export const KNOWN = new Set(['REVISION_SENT', 'AGREEMENT_REACHED', 'SENDER_CHANGED', 'SEND_REMINDER_12', 'SEND_REMINDER_3', 'SEND_OVERDUE', 'EXCHANGE_CONFIRMED', 'EXCHANGE_COMPLETED', 'STEAM_ACCEPTED_BY_BOTH', 'AGREEMENT_CANCELED', 'AGREEMENT_NOT_SENT', 'MESSAGE_RECEIVED', 'AUTO_LISTED', 'MODERATION_CASE', 'SANCTION_ISSUED', 'REQUEST_MATCH', 'SAVED_CHEAPER', 'SAVED_GONE', 'TEST']);
const OFFER = /^(OFFER|TRADE)_SENT$|^OFFER_CREATED$/;
/** Never a name, a skin or a price: only which sentence to show, in the phone's language, and which trade to open. */
export const applePayload = (n: AppleNews) => ({
  aps: { alert: { 'loc-key': 'PUSH_' + (OFFER.test(n.kind) ? 'OFFER' : KNOWN.has(n.kind) ? n.kind : 'NEWS') }, sound: 'default', ...(n.tradeId ? { 'thread-id': n.tradeId } : {}) },
  ...(n.tradeId && /^[A-Za-z0-9_-]{1,100}$/.test(n.tradeId) ? { trade: n.tradeId } : n.kind === 'REQUEST_MATCH' ? { open: 'looking-for' } : n.kind.startsWith('SAVED_') ? { open: 'market' } : {}),
});

export class ApplePush {
  private readonly key: KeyObject;
  private made: { token: string; at: number } | null = null;
  constructor(private readonly config: AppleConfig, private readonly host = APPLE_HOST, private readonly now: () => number = Date.now) {
    if (!/^[A-Z0-9]{10}$/.test(config.keyId) || !/^[A-Z0-9]{10}$/.test(config.teamId) || !/^[A-Za-z0-9.-]{3,100}$/.test(config.topic)) throw new Error('APNS_KEY_ID, APNS_TEAM_ID or APNS_TOPIC is not valid');
    this.key = createPrivateKey(Buffer.from(config.keyBase64, 'base64').toString('utf8'));
    if (this.key.asymmetricKeyType !== 'ec') throw new Error('APNS_KEY_BASE64 is not an Apple key');
  }
  /** Apple refuses tokens older than an hour, and also a new one for every notice. */
  token(): string {
    if (this.made && this.now() - this.made.at < TOKEN_MS) return this.made.token;
    const part = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
    const head = part({ alg: 'ES256', kid: this.config.keyId }) + '.' + part({ iss: this.config.teamId, iat: Math.floor(this.now() / 1000) });
    this.made = { token: head + '.' + sign('sha256', Buffer.from(head), { key: this.key, dsaEncoding: 'ieee-p1363' }).toString('base64url'), at: this.now() };
    return this.made.token;
  }
  /** One connection for all of them; Apple only speaks HTTP/2. Results in the same order. */
  async send(list: { device: string; news: AppleNews }[]): Promise<{ result: AppleResult; reason?: string }[]> {
    if (!list.length) return [];
    const session = connect(this.host);
    session.on('error', () => { /* each request fails by itself */ });
    try {
      return await Promise.all(list.map(({ device, news }) => new Promise<{ result: AppleResult; reason?: string }>(done => {
        const collapse = (news.tradeId ?? news.kind).slice(0, 64);
        const req = session.request({ ':method': 'POST', ':path': APPLE_PATH + device, authorization: 'bearer ' + this.token(), 'apns-topic': this.config.topic, 'apns-push-type': 'alert', 'apns-priority': '10', 'apns-expiration': String(Math.floor(this.now() / 1000) + 86_400), 'apns-collapse-id': collapse, 'content-type': 'application/json' });
        let status = 0, body = '';
        req.setTimeout(TIMEOUT_MS, () => req.close());
        req.on('response', h => { status = Number(h[':status']); });
        req.setEncoding('utf8'); req.on('data', d => { if (body.length < 1000) body += d; });
        req.on('error', () => { /* 'close' always follows */ });
        req.on('close', () => {
          const reason = /"reason"\s*:\s*"([A-Za-z]{1,60})"/.exec(body)?.[1] ?? (status ? undefined : 'NoAnswer');
          // The app was deleted, or the address is not of this app.
          done(status === 200 ? { result: 'sent' } : { result: status === 410 || reason === 'BadDeviceToken' || reason === 'DeviceTokenNotForTopic' ? 'gone' : 'failed', reason });
        });
        req.end(JSON.stringify(applePayload(news)));
      })));
    } finally { session.close(); }
  }
}
