import { randomUUID } from 'node:crypto';
import { statfs } from 'node:fs/promises';
import type { Database } from './db.ts';
import type { LogFn, Metrics } from './observability.ts';

export type Check = { id: string; ok: boolean; detail: string };
const TEXT: Record<string, string> = {
  database: 'La base de datos no responde', errors: 'La API está dando errores', web: 'La web falla en los navegadores', prices: 'Los precios no se actualizan',
  steam: 'Steam no deja leer inventarios', disk: 'Queda poco disco', memory: 'La API usa demasiada memoria', backup: 'No hay copia de seguridad reciente', moderation: 'Hay un caso de moderación sin atender',
};
const REMIND_MS = 6 * 3_600_000, BAD_ROUNDS = 2;
/** Discord's and Slack's webhooks take this same body; only https. */
export const webhookBody = (text: string) => JSON.stringify({ content: text, text });

/**
 * S26-B: the deployment watches itself once a minute and says it when something is wrong and when it is over: to the operator's
 * webhook if there is one, and to every moderator as a normal notification (which their browser can show, ADR-018).
 * What it cannot see is itself being down: that is .github/workflows/uptime.yml.
 */
export class Monitor {
  private readonly state = new Map<string, { bad: number; since: number; told: number; last: Check }>();
  private readonly clientErrors: number[] = []; private readonly steam: { at: number; ok: boolean }[] = [];
  private lastErrors: { at: number; n: number }[] = [];
  constructor(private readonly db: Database, private readonly metrics: Metrics, private readonly options: { webhook?: string; log?: LogFn; site: string; memoryMb?: () => number }, private readonly send: typeof fetch = fetch, private readonly now: () => number = Date.now, private readonly disk: () => Promise<{ bavail: number; blocks: number }> = () => statfs('/')) {
    if (options.webhook && !/^https:\/\//.test(options.webhook)) throw Error('ALERT_WEBHOOK_URL must be https');
  }
  clientError() { this.clientErrors.push(this.now()); if (this.clientErrors.length > 1000) this.clientErrors.shift(); }
  steamRead(ok: boolean) { this.steam.push({ at: this.now(), ok }); if (this.steam.length > 200) this.steam.shift(); this.metrics.inc('skintandem_steam_reads_total', { result: ok ? 'ok' : 'failed' }); }

  private async look(): Promise<Check[]> {
    const now = this.now(), out: Check[] = [], add = (id: string, ok: boolean, detail: string) => out.push({ id, ok, detail });
    const errors = this.metrics.value('skintandem_unhandled_errors_total');
    this.lastErrors = [...this.lastErrors.filter(x => now - x.at < 10 * 60_000), { at: now, n: errors }];
    const fresh = errors - this.lastErrors[0]!.n; add('errors', fresh < 5, `${fresh} errores en 10 minutos`);
    const client = this.clientErrors.filter(t => now - t < 10 * 60_000).length; add('web', client < 20, `${client} errores de navegador en 10 minutos`);
    const reads = this.steam.filter(s => now - s.at < 30 * 60_000), good = reads.filter(s => s.ok).length;
    add('steam', reads.length < 6 || good * 4 >= reads.length, `${good} de ${reads.length} lecturas de Steam bien en 30 minutos`);
    const rss = this.options.memoryMb?.() ?? Math.round(process.memoryUsage().rss / 1048576); add('memory', rss < 650, `${rss} MB`);
    try { const d = await this.disk(), used = Math.round(100 - 100 * d.bavail / d.blocks); add('disk', used < 85, `${used} % usado`); } catch { /* not measurable here */ }
    try {
      const [r] = await this.db.query<{ prices: number | null; backup: number | null; oldest: number | null }>(`SELECT (SELECT extract(epoch FROM now()-max(last_success_at))/60 FROM pricing_refresh)::float8 AS prices,
        (SELECT extract(epoch FROM now()-at)/3600 FROM ops_heartbeats WHERE name='backup')::float8 AS backup,
        (SELECT extract(epoch FROM now()-min(created_at))/3600 FROM (SELECT created_at FROM reports WHERE status='OPEN' UNION ALL SELECT created_at FROM disputes WHERE status='OPEN' UNION ALL SELECT created_at FROM appeals WHERE status='OPEN'
          -- S26-K: a broken agreement waits from the moment a moderator may decide (the trader explained it, or had a day to).
          UNION ALL SELECT LEAST(statement_at,created_at+interval '24 hours') FROM agreement_cases WHERE status='OPEN' AND (statement_at IS NOT NULL OR created_at<now()-interval '24 hours')) q)::float8 AS oldest`);
      add('database', true, 'responde');
      if (r!.prices !== null) add('prices', r!.prices < 180, `última lectura buena hace ${Math.round(r!.prices)} min`);
      if (r!.backup !== null) add('backup', r!.backup < 27, `última hace ${Math.round(r!.backup)} h`);
      add('moderation', !(r!.oldest! > 24), r!.oldest ? `el más antiguo espera ${Math.round(r!.oldest)} h` : 'nada pendiente');
    } catch { add('database', false, 'no responde'); }
    return out;
  }
  async round() {
    const now = this.now();
    for (const c of await this.look()) {
      const s = this.state.get(c.id) ?? { bad: 0, since: now, told: 0, last: c };
      s.last = c;
      if (c.ok) { if (s.told) await this.tell(`✅ Resuelto: ${TEXT[c.id]} (${c.detail}).`); s.bad = 0; s.told = 0; s.since = now; }
      // Two rounds in a row: a one-minute blip is not worth waking anybody.
      else if (++s.bad >= BAD_ROUNDS && now - s.told >= REMIND_MS) { await this.tell(`🔴 ${TEXT[c.id]} (${c.detail}). ${this.options.site}`); s.told = now; }
      this.state.set(c.id, s);
    }
  }
  private async tell(text: string) {
    this.options.log?.({ level: 'error', msg: 'alert', text });
    if (this.options.webhook) await this.send(this.options.webhook, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json' }, body: webhookBody(text), signal: AbortSignal.timeout(10_000) }).catch(() => this.options.log?.({ level: 'warn', msg: 'alert_webhook_failed' }));
    try { for (const { user_id } of await this.db.query<{ user_id: string }>("SELECT user_id FROM staff_roles WHERE role='moderator'")) await this.db.query("INSERT INTO notifications(id,user_id,trade_id,kind,message) VALUES($1,$2,NULL,'OPS_ALERT',$3)", [randomUUID(), user_id, text]); } catch { /* the database may be what is down */ }
  }
  checks(): Check[] { return [...this.state.values()].map(s => s.last); }
  publicStatus() { const bad = [...this.state.values()].filter(s => s.bad >= BAD_ROUNDS).map(s => s.last.id).filter(id => ['database', 'errors', 'web', 'prices', 'steam', 'backup', 'disk', 'memory'].includes(id)); return { status: bad.length ? 'degraded' : 'ok', problems: bad }; }
}
export function startMonitor(m: Monitor, everyMs = 60_000): () => void {
  let running = false;
  const timer = setInterval(() => { if (running) return; running = true; void m.round().catch(() => {}).finally(() => { running = false; }); }, everyMs);
  timer.unref(); return () => clearInterval(timer);
}
