import { randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { SQL } from './db.ts';

// Observability without new dependencies: a small Prometheus text registry, request IDs and
// structured JSON logs. Privacy rules: never log cookies, CSRF tokens, bodies, query strings,
// IP addresses or user IDs; label HTTP metrics with the route *template*, never the raw URL.

export type LogEntry = Record<string, string | number | boolean | null>;
export type LogFn = (entry: LogEntry) => void;
export const jsonStdout: LogFn = entry => process.stdout.write(JSON.stringify({ ts: new Date().toISOString(), ...entry }) + '\n');

type Labels = Record<string, string>;
const DURATION_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];
const escape = (v: string) => v.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"');
const key = (labels: Labels) => Object.keys(labels).sort().map(k => `${k}="${escape(labels[k]!)}"`).join(',');

export class Metrics {
  private readonly counters = new Map<string, { help: string; values: Map<string, number> }>();
  private readonly histograms = new Map<string, { help: string; series: Map<string, { buckets: number[]; sum: number; count: number }> }>();

  counter(name: string, help: string) { if (!this.counters.has(name)) this.counters.set(name, { help, values: new Map() }); return this; }
  histogram(name: string, help: string) { if (!this.histograms.has(name)) this.histograms.set(name, { help, series: new Map() }); return this; }

  inc(name: string, labels: Labels = {}, by = 1) {
    const c = this.counters.get(name); if (!c) throw Error('Unknown counter ' + name);
    const k = key(labels); c.values.set(k, (c.values.get(k) ?? 0) + by);
  }
  observe(name: string, labels: Labels, seconds: number) {
    const h = this.histograms.get(name); if (!h) throw Error('Unknown histogram ' + name);
    const k = key(labels);
    let s = h.series.get(k);
    if (!s) { s = { buckets: DURATION_BUCKETS.map(() => 0), sum: 0, count: 0 }; h.series.set(k, s); }
    DURATION_BUCKETS.forEach((b, i) => { if (seconds <= b) s!.buckets[i]!++; });
    s.sum += seconds; s.count++;
  }
  value(name: string, labels: Labels = {}) { return this.counters.get(name)?.values.get(key(labels)) ?? 0; }

  render(): string {
    const out: string[] = [];
    for (const [name, c] of this.counters) {
      out.push(`# HELP ${name} ${c.help}`, `# TYPE ${name} counter`);
      for (const [k, v] of c.values) out.push(`${name}${k ? `{${k}}` : ''} ${v}`);
    }
    for (const [name, h] of this.histograms) {
      out.push(`# HELP ${name} ${h.help}`, `# TYPE ${name} histogram`);
      for (const [k, s] of h.series) {
        const sep = k ? k + ',' : '';
        DURATION_BUCKETS.forEach((b, i) => out.push(`${name}_bucket{${sep}le="${b}"} ${s.buckets[i]}`));
        out.push(`${name}_bucket{${sep}le="+Inf"} ${s.count}`, `${name}_sum${k ? `{${k}}` : ''} ${s.sum}`, `${name}_count${k ? `{${k}}` : ''} ${s.count}`);
      }
    }
    return out.join('\n') + '\n';
  }
}

export function createMetrics() {
  return new Metrics()
    .counter('skintandem_http_requests_total', 'HTTP requests by method, route template and status')
    .histogram('skintandem_http_request_duration_seconds', 'HTTP request duration by method and route template')
    .counter('skintandem_rate_limited_total', 'Requests rejected by a rate-limit bucket')
    .counter('skintandem_unhandled_errors_total', 'Unexpected server errors (HTTP 500)')
    .counter('skintandem_client_errors_total', 'Errors reported by browsers')
    .counter('skintandem_steam_reads_total', 'Inventory reads from Steam by result')
    .counter('skintandem_database_unavailable_total', 'Requests answered 503 because PostgreSQL was unreachable')
    .counter('skintandem_db_idle_client_errors_total', 'Idle PostgreSQL clients terminated by the server');
}

const INCOMING_ID = /^[A-Za-z0-9._-]{8,64}$/;
export type ObservedRequest = Request & { requestId?: string };

/** Must run before routing. Route templates are read on 'finish', after Express matched the route. */
export function requestObservability(metrics: Metrics, log?: LogFn) {
  return (req: ObservedRequest, res: Response, next: NextFunction) => {
    const incoming = req.headers['x-request-id'];
    req.requestId = typeof incoming === 'string' && INCOMING_ID.test(incoming) ? incoming : randomUUID();
    res.setHeader('x-request-id', req.requestId);
    const started = process.hrtime.bigint();
    res.on('finish', () => {
      const seconds = Number(process.hrtime.bigint() - started) / 1e9;
      // Unknown paths share one label so scanners cannot create unbounded series.
      const route = req.route?.path ? String(req.baseUrl || '') + String(req.route.path) : req.originalUrl.split('?')[0] === '/metrics' ? '/metrics' : 'unmatched';
      const method = ['GET', 'POST', 'PATCH', 'DELETE', 'PUT', 'OPTIONS', 'HEAD'].includes(req.method) ? req.method : 'OTHER';
      const status = String(res.statusCode);
      metrics.inc('skintandem_http_requests_total', { method, route, status });
      metrics.observe('skintandem_http_request_duration_seconds', { method, route }, seconds);
      log?.({ level: res.statusCode >= 500 ? 'error' : 'info', msg: 'request', requestId: req.requestId ?? null, method, route, status: res.statusCode, ms: Math.round(seconds * 1000) });
    });
    next();
  };
}

const digest = (v: string) => createHash('sha256').update(v, 'utf8').digest();

/** `/metrics` is off unless a token of at least 24 characters is configured. Bearer auth, constant-time compare. */
export function metricsHandler(metrics: Metrics, db: SQL, token: string | undefined) {
  const expected = token && token.length >= 24 ? digest(token) : undefined;
  return async (req: Request, res: Response) => {
    if (!expected) { res.status(404).json({ error: 'NOT_FOUND', message: 'Not found' }); return; }
    const header = req.headers.authorization ?? '';
    const given = header.startsWith('Bearer ') ? digest(header.slice(7)) : undefined;
    if (!given || !timingSafeEqual(given, expected)) { res.status(401).setHeader('www-authenticate', 'Bearer').json({ error: 'UNAUTHORIZED', message: 'Metrics token required' }); return; }
    try {
      const body = metrics.render() + await businessMetrics(db);
      res.status(200).setHeader('content-type', 'text/plain; version=0.0.4; charset=utf-8').setHeader('cache-control', 'no-store').send(body);
    } catch {
      metrics.inc('skintandem_unhandled_errors_total');
      res.status(503).json({ error: 'METRICS_UNAVAILABLE', message: 'Metrics temporarily unavailable' });
    }
  };
}

/**
 * Aggregated product and moderation gauges, computed per scrape. Counts only: no user IDs,
 * names, items or amounts. Fine at MVP volume; move to periodic snapshots when tables grow.
 */
export async function businessMetrics(db: SQL): Promise<string> {
  const out: string[] = [];
  const gauge = (name: string, help: string, rows: Array<[Labels, number]>) => {
    out.push(`# HELP ${name} ${help}`, `# TYPE ${name} gauge`);
    for (const [labels, v] of rows) { const k = key(labels); out.push(`${name}${k ? `{${k}}` : ''} ${v}`); }
  };
  const trades = await db.query<{ status: string; verification: string; n: number }>("SELECT status,COALESCE(steam_verification,'NONE') AS verification,count(*)::int AS n FROM trades GROUP BY 1,2 ORDER BY 1,2");
  gauge('skintandem_trades', 'Trades by status and Steam verification source (REPORTED is user-supplied, never evidence)', trades.map(r => [{ status: r.status, steam_verification: r.verification }, r.n]));
  const [listings] = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM listings WHERE status='active'");
  gauge('skintandem_active_listings', 'Active listings', [[{}, listings!.n]]);
  const [sessions] = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM app_sessions WHERE revoked_at IS NULL AND expires_at>now()');
  gauge('skintandem_active_sessions', 'Unexpired, unrevoked application sessions', [[{}, sessions!.n]]);
  const queue = await db.query<{ kind: string; n: number; oldest: number | null }>(`
    SELECT 'reports' AS kind,count(*)::int AS n,EXTRACT(EPOCH FROM now()-min(created_at))::float8 AS oldest FROM reports WHERE status='OPEN'
    UNION ALL SELECT 'disputes',count(*)::int,EXTRACT(EPOCH FROM now()-min(created_at))::float8 FROM disputes WHERE status='OPEN'
    UNION ALL SELECT 'appeals',count(*)::int,EXTRACT(EPOCH FROM now()-min(created_at))::float8 FROM appeals WHERE status='OPEN'
    UNION ALL SELECT 'agreements',count(*)::int,EXTRACT(EPOCH FROM now()-min(created_at))::float8 FROM agreement_cases WHERE status='OPEN'`);
  gauge('skintandem_moderation_open', 'Open moderation cases', queue.map(r => [{ kind: r.kind }, r.n]));
  gauge('skintandem_moderation_oldest_open_seconds', 'Age of the oldest open case (0 when none)', queue.map(r => [{ kind: r.kind }, Math.round(Number(r.oldest ?? 0))]));
  const sanctions = await db.query<{ kind: string; n: number }>("SELECT kind,count(*)::int AS n FROM sanctions WHERE revoked_at IS NULL AND (kind<>'RESTRICTED' OR ends_at>now()) GROUP BY kind ORDER BY kind");
  gauge('skintandem_active_sanctions', 'Active sanctions by kind', sanctions.map(r => [{ kind: r.kind }, r.n]));
  return out.join('\n') + '\n';
}
