import { Controller, Get, Inject, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Anonymous } from './auth.ts';
import { RateLimit } from './rate-limit.ts';
import type { LogFn } from './observability.ts';

export const EXCHANGE_RATES = 'EXCHANGE_RATES';
/** The euro reference rates of the European Central Bank: free, no key, one file per working day. */
const SOURCE = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';
const FRESH_MS = 6 * 3_600_000, RETRY_MS = 15 * 60_000;
export type Rates = { date: string; rates: Record<string, number> };
/** Only the currency/rate pairs. Anything unexpected → null, never a half-read table. */
export function parseEcb(xml: string): Rates | null {
  const date = /<Cube\s+time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml)?.[1], rates: Record<string, number> = {};
  for (const m of xml.matchAll(/<Cube\s+currency=['"]([A-Z]{3})['"]\s+rate=['"](\d+(?:\.\d+)?)['"]\s*\/>/g)) { const n = Number(m[2]); if (Number.isFinite(n) && n > 0) rates[m[1]!] = n; }
  return date && rates.USD && Object.keys(rates).length >= 10 ? { date, rates } : null;
}
/** S25-B: prices are stored in euros; the web shows them in the currency each person chooses. Display only. */
export class ExchangeRates {
  private last: Rates | null = null;
  private next = 0;
  private running: Promise<void> | null = null;
  constructor(private readonly load: (() => Promise<string>) | null, private readonly fixed: Rates | null = null, private readonly log?: LogFn, private readonly now: () => number = Date.now) {}
  async current(): Promise<Rates | null> {
    if (this.load && this.now() >= this.next) {
      this.running ??= this.refresh().finally(() => { this.running = null; });
      if (!this.last) await this.running; // with an older table there is no need to wait
    }
    return this.last ?? this.fixed;
  }
  private async refresh() {
    this.next = this.now() + RETRY_MS;
    try { const r = parseEcb(await this.load!()); if (!r) throw new Error('FORMAT'); this.last = r; this.next = this.now() + FRESH_MS; }
    catch (e) { this.log?.({ level: 'warn', msg: 'exchange_rates_unavailable', error: e instanceof Error ? e.name : typeof e }); }
  }
}
export const loadEcb = async () => {
  const r = await fetch(SOURCE, { signal: AbortSignal.timeout(8_000), redirect: 'error' });
  if (!r.ok) throw new Error('HTTP');
  const text = await r.text();
  if (text.length > 100_000) throw new Error('SIZE');
  return text;
};
/** The local demo never calls anyone. */
export const DEMO_RATES: Rates = { date: '2026-12-21', rates: { USD: 1.07, GBP: 0.84, JPY: 173, CNY: 7.18, BRL: 6.08, PLN: 4.43, SEK: 11.25, CHF: 0.93, TRY: 55.07, CAD: 1.54, AUD: 1.65 } };

@ApiTags('Exchange rates')
@Controller('api/v1')
export class ExchangeRatesController {
  constructor(@Inject(EXCHANGE_RATES) private readonly rates: ExchangeRates) {}
  @Anonymous() @RateLimit('public') @Get('public/exchange-rates') async get(@Res({ passthrough: true }) res: Response) {
    const r = await this.rates.current();
    res.setHeader('Cache-Control', r ? 'public, max-age=3600' : 'no-store');
    return { base: 'EUR', date: r?.date ?? null, rates: r?.rates ?? {} };
  }
}
