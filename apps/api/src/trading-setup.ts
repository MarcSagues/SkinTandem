import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { Database, SQL } from './db.ts';
import { fail } from './errors.ts';
import { parseTradeUrl } from '../../../packages/steam-adapter/src/index.ts';

// Steam trading setup: Trade URL (offers without being Steam friends) + inventory visibility.
// Rule (Marc, 2026-12-19): no listing, request or trade without a configured Trade URL.

const DEMO_KEY = createHash('sha256').update('skintandem-local-demo-only-not-a-secret', 'utf8').digest();

/** AES-256-GCM with the user ID as associated data, so a ciphertext cannot be moved to another user. */
export class TradeTokenCipher {
  constructor(private readonly key: Buffer, readonly version = 1) {
    if (key.length !== 32) throw Error('Trade link key must be 32 bytes');
  }
  /** Demo uses a fixed, published key: demo tokens are fictional. Real deployments must pass TRADE_LINK_KEY. */
  static fromConfig(demo: boolean, base64Key?: string) {
    if (base64Key) return new TradeTokenCipher(Buffer.from(base64Key, 'base64'));
    if (!demo) throw Error('TRADE_LINK_KEY (32 bytes, base64) is required outside the local demo');
    return new TradeTokenCipher(DEMO_KEY);
  }
  encrypt(userId: string, token: string) {
    const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', this.key, iv);
    c.setAAD(Buffer.from(userId, 'utf8'));
    const ct = Buffer.concat([c.update(token, 'utf8'), c.final()]);
    return [iv, c.getAuthTag(), ct].map(b => b.toString('base64')).join('.');
  }
  decrypt(userId: string, blob: string) {
    const [iv, tag, ct] = blob.split('.').map(p => Buffer.from(p, 'base64'));
    const d = createDecipheriv('aes-256-gcm', this.key, iv!);
    d.setAAD(Buffer.from(userId, 'utf8')); d.setAuthTag(tag!);
    return Buffer.concat([d.update(ct!), d.final()]).toString('utf8');
  }
}

type SetupRow = { user_id: string; partner_account_id: string; token_ciphertext: string; key_version: number; bound_steam_id: string | null; inventory_visibility: string; inventory_checked_at: string | null; updated_at: string };

/** Listing, requests and trades need a Trade URL on both sides. Checked inside the same transaction as the write. */
export async function assertTradeReady(q: SQL, actor: string, counterparty?: string) {
  if (!(await q.query('SELECT 1 FROM steam_trading_setup WHERE user_id=$1', [actor])).length)
    fail(403, 'TRADE_URL_REQUIRED', 'Add your Steam Trade URL before listing or trading');
  if (counterparty && !(await q.query('SELECT 1 FROM steam_trading_setup WHERE user_id=$1', [counterparty])).length)
    fail(409, 'COUNTERPARTY_NOT_READY', 'This trader has not finished their Steam trading setup yet');
}

const HANDOFF_STATUSES = ['AGREED'];

export class TradingSetupService {
  constructor(readonly db: Database, private readonly cipher: TradeTokenCipher) {}

  /** The owner's view. The token is never returned, only its last two characters. */
  async status(actor: string) {
    const [u] = await this.db.query<{ steam_id: string | null; identity_verified: boolean }>('SELECT steam_id,identity_verified FROM users WHERE id=$1', [actor]);
    const [s] = await this.db.query<SetupRow>('SELECT * FROM steam_trading_setup WHERE user_id=$1', [actor]);
    const tokenHint = s ? this.cipher.decrypt(actor, s.token_ciphertext).slice(-2) : null;
    return {
      tradeUrl: s ? { configured: true, partnerAccountId: s.partner_account_id, maskedUrl: `https://steamcommunity.com/tradeoffer/new/?partner=${s.partner_account_id}&token=••••${tokenHint}`, boundToVerifiedSteam: s.bound_steam_id !== null, updatedAt: new Date(String(s.updated_at)).toISOString() } : { configured: false },
      inventory: { visibility: s?.inventory_visibility ?? 'UNKNOWN', checkedAt: s?.inventory_checked_at ? new Date(String(s.inventory_checked_at)).toISOString() : null },
      verifiedSteamIdentity: Boolean(u?.identity_verified && u.steam_id),
    };
  }

  async save(actor: string, url: string) {
    return this.db.transaction(async q => {
      const [u] = await q.query<{ steam_id: string | null; identity_verified: boolean }>('SELECT steam_id,identity_verified FROM users WHERE id=$1 FOR UPDATE', [actor]);
      const verified = u?.identity_verified && u.steam_id ? u.steam_id : undefined;
      let parsed;
      try { parsed = parseTradeUrl(url.trim(), verified); }
      catch (e) {
        if (e instanceof Error && /does not match/.test(e.message)) fail(422, 'TRADE_URL_ACCOUNT_MISMATCH', 'This Trade URL belongs to a different Steam account than the one you signed in with');
        fail(422, 'INVALID_TRADE_URL', 'Paste the full Trade URL from Steam (steamcommunity.com/tradeoffer/new/?partner=…&token=…)');
      }
      const token = parsed.url.slice(parsed.url.indexOf('&token=') + 7);
      const bound = verified ? parsed.recipientSteamId64 : null;
      if (bound && (await q.query('SELECT 1 FROM steam_trading_setup WHERE bound_steam_id=$1 AND user_id<>$2', [bound, actor])).length)
        fail(409, 'TRADE_URL_IN_USE', 'This Steam account is already linked to another SkinTandem account');
      await q.query(
        `INSERT INTO steam_trading_setup(user_id,partner_account_id,token_ciphertext,key_version,bound_steam_id) VALUES($1,$2,$3,$4,$5)
         ON CONFLICT (user_id) DO UPDATE SET partner_account_id=EXCLUDED.partner_account_id,token_ciphertext=EXCLUDED.token_ciphertext,key_version=EXCLUDED.key_version,bound_steam_id=EXCLUDED.bound_steam_id,updated_at=now()`,
        [actor, parsed.partnerAccountId, this.cipher.encrypt(actor, token), this.cipher.version, bound]);
      return { saved: true, boundToVerifiedSteam: bound !== null };
    });
  }

  async remove(actor: string) {
    await this.db.query('DELETE FROM steam_trading_setup WHERE user_id=$1', [actor]);
    return { removed: true };
  }

  /**
   * What the trade room shows for the Steam step. Only the sender (initiator) of an agreed trade receives
   * the recipient's link, and only when it is bound to the recipient's verified SteamID. Demo links never
   * leave the server. The recipient is told who will send the offer.
   */
  private prefill(tradeId: string, senderId: string) { return handoffPrefill(this.db, tradeId, senderId); }

  async handoff(actor: string, tradeId: string) {
    const [t] = await this.db.query<{ initiator_id: string; recipient_id: string; status: string; closure_requested_by:string|null }>('SELECT initiator_id,recipient_id,status,closure_requested_by FROM trades WHERE id=$1 AND (initiator_id=$2 OR recipient_id=$2)', [tradeId, actor]);
    if (!t) fail(404, 'NOT_FOUND', 'Trade not found');
    if(t.closure_requested_by)return {role:null,available:false,reason:'CLOSURE_PENDING' as const};
    if(t.status==='PENDING_ON_STEAM')return {role:null,available:false,reason:'OFFER_REPORTED' as const};
    if (!HANDOFF_STATUSES.includes(t.status)) return { role: null, available: false, reason: 'NOT_AGREED' as const };
    if (actor !== t.initiator_id) return { role: 'RECIPIENT' as const, available: false, reason: 'OTHER_SENDS' as const };
    const [s] = await this.db.query<SetupRow>('SELECT * FROM steam_trading_setup WHERE user_id=$1', [t.recipient_id]);
    if (!s) return { role: 'SENDER' as const, available: false, reason: 'RECIPIENT_NOT_CONFIGURED' as const };
    if (!s.bound_steam_id) return { role: 'SENDER' as const, available: false, reason: 'RECIPIENT_NOT_VERIFIED' as const };
    // Re-validate on the way out: the stored link must still decrypt and match the verified recipient.
    try {
      const url = parseTradeUrl(`https://steamcommunity.com/tradeoffer/new/?partner=${s.partner_account_id}&token=${this.cipher.decrypt(t.recipient_id, s.token_ciphertext)}`, s.bound_steam_id).url;
      return { role: 'SENDER' as const, available: true, url, recipientSteamId64: s.bound_steam_id, prefill: await this.prefill(tradeId, t.initiator_id) };
    } catch {
      return { role: 'SENDER' as const, available: false, reason: 'RECIPIENT_LINK_INVALID' as const };
    }
  }
}

/**
 * S15-B (ADR-014 phase 1): what the optional browser extension needs to pre-select the agreed items in Steam's trade
 * window. Only the sender of an agreed trade receives it, alongside the link. Items come from the accepted revision
 * (frozen), and every one must still be a Steam item owned by the same player; otherwise there is no prefill and the
 * sender adds the items by hand, exactly as without the extension.
 */
export async function handoffPrefill(db: Database, tradeId: string, senderId: string) {
  const rows = await db.query<{ steam_asset_id: string | null; owner_id: string; snapshot_owner_id: string; title: string }>(
    `SELECT i.steam_asset_id,i.owner_id,ra.snapshot_owner_id,ra.snapshot_title AS title
       FROM trades t JOIN revision_assets ra ON ra.trade_id=t.id AND ra.revision=t.accepted_revision
       JOIN inventory_items i ON i.id=ra.asset_id
      WHERE t.id=$1 ORDER BY ra.asset_id`, [tradeId]);
  if (!rows.length || rows.some(r => !r.steam_asset_id || r.owner_id !== r.snapshot_owner_id)) return null;
  const pick = (mine: boolean) => rows.filter(r => (r.snapshot_owner_id === senderId) === mine).map(r => ({ assetId: r.steam_asset_id!, title: r.title }));
  return { code: tradeCode(tradeId), give: pick(true), receive: pick(false) };
}
/** Short code shown in the Steam offer message and in the trade room, so both players can match them. */
export const tradeCode = (tradeId: string) => 'ST-' + (tradeId.replace(/[^A-Za-z0-9]/g, '').toUpperCase() + '00000000').slice(0, 8);

/** Fictional demo Trade URLs so the seeded traders can trade. Never bound, so never revealed. */
export async function seedDemoTradingSetup(db: Database, cipher: TradeTokenCipher) {
  const demo: Array<[string, string, string]> = [['alice', '900000001', 'DemoAliceTok'], ['bob', '900000002', 'DemoBobToken'], ['charlie', '900000003', 'DemoCharlieT']];
  for (const [user, partner, token] of demo) {
    await db.query('INSERT INTO steam_trading_setup(user_id,partner_account_id,token_ciphertext,key_version) SELECT $1,$2,$3,$4 WHERE EXISTS(SELECT 1 FROM users WHERE id=$1) ON CONFLICT (user_id) DO NOTHING',
      [user, partner, cipher.encrypt(user, token), cipher.version]);
  }
}
