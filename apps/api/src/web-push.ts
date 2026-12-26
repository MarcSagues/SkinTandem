import { Body, Controller, Delete, Get, HttpCode, Inject, Post } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { sign } from 'node:crypto';
import { z } from 'zod';
import type { Database } from './db.ts';
import { Actor } from './auth.ts';
import type { VapidKey } from './derived-keys.ts';
import { fail } from './errors.ts';
import type { LogFn } from './observability.ts';
import { appleDevice, APPLE_HOST, type AppleNews, type ApplePush } from './apple-push.ts';

export const WEB_PUSH = 'WEB_PUSH';
const MAX_BROWSERS = 10, BATCH = 50, TIMEOUT_MS = 10_000;
/**
 * The address comes from the person's browser, and the server will call it: only the browsers' own push services are
 * accepted, so it can never be used to reach anything else.
 */
export function pushEndpoint(value: string): string | null {
  let u: URL;
  try { u = new URL(value); } catch { return null; }
  const h = u.hostname;
  // The iPhone app's own address (S26-AJ) has one exact shape; it is not a browser's.
  if (u.origin === APPLE_HOST) return appleDevice(value) ? value : null;
  const known = h === 'fcm.googleapis.com' || h === 'updates.push.services.mozilla.com' || h === 'web.push.apple.com' || h.endsWith('.push.apple.com') || h.endsWith('.notify.windows.com');
  return known && u.protocol === 'https:' && !u.port && !u.username && !u.password && value.length <= 1000 ? u.href : null;
}
const Subscription = z.object({ endpoint: z.string().min(20).max(1000) }).strict();
const endpointOf = (body: unknown) => {
  const r = Subscription.safeParse(body), e = r.success ? pushEndpoint(r.data.endpoint) : null;
  if (!e) fail(422, 'INVALID_INPUT', 'This browser cannot receive notifications');
  return e!;
};

/**
 * S25-C (ADR-018): browser notifications with the site closed. Each one is an empty wake-up: Google, Mozilla, Apple or
 * Microsoft never see who, what or which skin. The browser then reads the text from SkinTandem with its own session.
 */
export class WebPush {
  constructor(private readonly db: Database, private readonly key: VapidKey, private readonly subject: string, private readonly send: typeof fetch = fetch, private readonly now: () => number = Date.now, private readonly apple?: ApplePush, private readonly log?: LogFn) {}
  get iphone() { return !!this.apple; }
  get publicKey() { return this.key.publicKey; }

  async subscribe(actor: string, endpoint: string) {
    if (appleDevice(endpoint) && !this.apple) fail(503, 'PUSH_UNAVAILABLE', 'Notifications on iPhone are not available yet');
    // The same browser with another account: it now belongs to whoever is signed in.
    await this.db.query('INSERT INTO push_subscriptions(endpoint,user_id) VALUES($1,$2) ON CONFLICT(endpoint) DO UPDATE SET user_id=EXCLUDED.user_id,created_at=now()', [endpoint, actor]);
    await this.db.query('DELETE FROM push_subscriptions WHERE user_id=$1 AND endpoint NOT IN (SELECT endpoint FROM push_subscriptions WHERE user_id=$1 ORDER BY created_at DESC,endpoint LIMIT $2)', [actor, MAX_BROWSERS]);
    return { subscribed: true };
  }
  async unsubscribe(actor: string, endpoint: string) {
    await this.db.query('DELETE FROM push_subscriptions WHERE endpoint=$1 AND user_id=$2', [endpoint, actor]);
    return { subscribed: false };
  }

  private token(audience: string) {
    const part = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
    const head = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: audience, exp: Math.floor(this.now() / 1000) + 12 * 3600, sub: this.subject });
    return head + '.' + sign('sha256', Buffer.from(head), { key: this.key.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  }
  /** Wakes the browsers of everyone with something new. Marked before sending: one lost wake-up is better than a repeated one. */
  async deliver(): Promise<number> {
    const due = await this.db.query<{ user_id: string; kind: string; trade_id: string | null; created_at: string }>(`UPDATE notifications SET pushed_at=now() WHERE id IN (
        SELECT n.id FROM notifications n WHERE n.pushed_at IS NULL AND n.read_at IS NULL AND n.created_at>now()-interval '10 minutes'
          AND EXISTS(SELECT 1 FROM push_subscriptions s WHERE s.user_id=n.user_id AND s.created_at<=n.created_at) ORDER BY n.created_at LIMIT 500) RETURNING user_id,kind,trade_id,created_at`);
    if (!due.length) return 0;
    const all = await this.db.query<{ endpoint: string; user_id: string; created_at: string }>('SELECT endpoint,user_id,created_at FROM push_subscriptions WHERE user_id=ANY($1::text[])', [[...new Set(due.map(d => d.user_id))]]);
    const to = all.filter(s => !appleDevice(s.endpoint));
    let sent = await this.deliverApple(all.filter(s => appleDevice(s.endpoint)), due);
    for (let i = 0; i < to.length; i += BATCH) await Promise.all(to.slice(i, i + BATCH).map(async ({ endpoint }) => {
      const r = await this.send(endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { TTL: '86400', Urgency: 'high', 'Content-Length': '0', Authorization: `vapid t=${this.token(new URL(endpoint).origin)}, k=${this.key.publicKey}` } }).catch(() => null);
      if (r?.ok) sent++;
      // The browser was uninstalled or the permission withdrawn.
      if (r?.status === 404 || r?.status === 410) await this.db.query('DELETE FROM push_subscriptions WHERE endpoint=$1', [endpoint]);
    }));
    return sent;
  }
  /** The app shows the sentence itself, so each piece of news is its own notice: the last three, one per trade and kind. */
  private async deliverApple(to: { endpoint: string; user_id: string; created_at: string }[], due: { user_id: string; kind: string; trade_id: string | null; created_at: string }[]): Promise<number> {
    if (!this.apple || !to.length) return 0;
    const list = to.flatMap(s => {
      const news = new Map(due.filter(n => n.user_id === s.user_id && new Date(n.created_at) >= new Date(s.created_at)).sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at)).map(n => [n.kind + ' ' + n.trade_id, { kind: n.kind, tradeId: n.trade_id }]));
      return [...news.values()].slice(-3).map(n => ({ endpoint: s.endpoint, device: appleDevice(s.endpoint)!, news: n }));
    });
    let sent = 0;
    for (let i = 0; i < list.length; i += BATCH) sent += (await this.toApple(list.slice(i, i + BATCH))).filter(r => r === 'sent').length;
    return sent;
  }
  private async toApple(list: { endpoint: string; device: string; news: AppleNews }[]) {
    const results = await this.apple!.send(list), gone = list.filter((_, i) => results[i]!.result === 'gone').map(x => x.endpoint);
    if (gone.length) await this.db.query('DELETE FROM push_subscriptions WHERE endpoint=ANY($1::text[])', [gone]);
    // A wrong key fails for everybody, so the reason has to be seen. Never the address of a phone.
    for (const reason of new Set(results.filter(r => r.result === 'failed').map(r => r.reason ?? 'Unknown'))) this.log?.({ level: 'warn', msg: 'push_apple_failed', error: reason });
    return results.map(r => r.result);
  }
  private readonly tested = new Map<string, number>();
  /** Only to a phone of this same person, and at most every twenty seconds. */
  async test(actor: string, endpoint: string) {
    const device = appleDevice(endpoint);
    if (!device || !this.apple || !(await this.db.query('SELECT 1 FROM push_subscriptions WHERE endpoint=$1 AND user_id=$2', [endpoint, actor])).length) fail(404, 'NOT_FOUND', 'Turn the notifications on first');
    for (const [who, at] of this.tested) if (this.now() - at > 20_000) this.tested.delete(who);
    if (this.tested.has(actor)) fail(429, 'RATE_LIMITED', 'Too many requests. Try again shortly.');
    this.tested.set(actor, this.now());
    return { sent: (await this.toApple([{ endpoint, device: device!, news: { kind: 'TEST', tradeId: null } }]))[0] === 'sent' };
  }
}

@ApiTags('Browser notifications')
@ApiCookieAuth('session')
@Controller('api/v1/me/push')
export class WebPushController {
  constructor(@Inject(WEB_PUSH) private readonly push: WebPush) {}
  @Get() key() { return { publicKey: this.push.publicKey, iphone: this.push.iphone }; }
  @HttpCode(200) @Post() on(@Actor() actor: string, @Body() body: unknown) { return this.push.subscribe(actor, endpointOf(body)); }
  @HttpCode(200) @Post('test') test(@Actor() actor: string, @Body() body: unknown) { return this.push.test(actor, endpointOf(body)); }
  @HttpCode(200) @Delete() off(@Actor() actor: string, @Body() body: unknown) { return this.push.unsubscribe(actor, endpointOf(body)); }
}

/** Every ten seconds; without anything new it is one indexed query. A failure is logged by name only. */
export function startPush(push: WebPush, log?: LogFn, everyMs = 10_000): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    push.deliver().then(n => { if (n) log?.({ level: 'info', msg: 'push_sent', count: n }); }, e => log?.({ level: 'warn', msg: 'push_failed', error: e instanceof Error ? e.name : typeof e })).finally(() => { running = false; });
  }, everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
