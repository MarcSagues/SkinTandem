import { type CanActivate, type ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { fail } from './errors.ts';

// Abuse prevention for a single API process: fixed windows held in memory.
// Several API instances need a shared store (Redis) before horizontal scaling; until then each
// process enforces its own limits. Keys are a session actor or the socket address. Behind a
// reverse proxy, Express `trust proxy` must be configured for that proxy only, never blindly.

export type Bucket = 'ip' | 'login' | 'public' | 'read' | 'write' | 'sync' | 'message' | 'report';
export type Policy = Record<Bucket, { limit: number; windowMs: number }>;

export const DEFAULT_RATE_POLICY: Policy = {
  ip: { limit: 600, windowMs: 60_000 },          // every request from one address, before authentication
  login: { limit: 20, windowMs: 60_000 },        // session creation per address
  public: { limit: 120, windowMs: 60_000 },      // the Market without signing in, per address
  read: { limit: 300, windowMs: 60_000 },        // authenticated GET per actor
  // S25-C (Marc): offers, canceling and confirming have no limit of their own. This one only stops a runaway script.
  write: { limit: 300, windowMs: 60_000 },       // authenticated POST/PATCH/DELETE per actor
  sync: { limit: 20, windowMs: 600_000 },        // inventory reads asked by hand (each one is a request to Steam)
  message: { limit: 20, windowMs: 60_000 },      // chat messages per actor
  report: { limit: 10, windowMs: 3_600_000 },    // reports + disputes per actor
};

export class RateLimiter {
  private readonly windows = new Map<string, { count: number; resetAt: number }>();
  constructor(readonly policy: Policy, private readonly now: () => number = Date.now, private readonly maxKeys = 50_000, private readonly onLimited?: (bucket: Bucket) => void) {}

  /** Counts one hit. Returns seconds to wait when over the limit, otherwise 0. */
  hit(bucket: Bucket, key: string): number {
    const { limit, windowMs } = this.policy[bucket];
    const id = bucket + '\u0000' + key, t = this.now();
    let w = this.windows.get(id);
    if (!w || w.resetAt <= t) {
      if (!w && this.windows.size >= this.maxKeys) this.evict(t);
      w = { count: 0, resetAt: t + windowMs };
      this.windows.set(id, w);
    }
    w.count++;
    if (w.count <= limit) return 0;
    this.onLimited?.(bucket);
    return Math.max(1, Math.ceil((w.resetAt - t) / 1000));
  }

  get size() { return this.windows.size; }

  private evict(t: number) {
    for (const [k, w] of this.windows) if (w.resetAt <= t) this.windows.delete(k);
    // Still full of live windows: drop the oldest insertions rather than grow without bound.
    for (const k of this.windows.keys()) { if (this.windows.size < this.maxKeys) break; this.windows.delete(k); }
  }
}

const RATE_KEY = 'skintandem:rate-bucket';
/** Overrides the default read/write bucket of an authenticated route; `false` exempts it (health probes). */
export const RateLimit = (bucket: Bucket | false) => SetMetadata(RATE_KEY, bucket);

/** One IPv6 customer usually owns a whole /64: counting single addresses would let them rotate past every limit. */
export function addressKey(ip: string): string {
  const v4 = /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (v4) return v4[1]!;
  if (!ip.includes(':')) return ip;
  const [head = '', tail] = ip.split('%')[0]!.toLowerCase().split('::');
  const left = head ? head.split(':') : [], right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return groups.slice(0, 4).map(g => g.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}
const clientAddress = (req: Request) => addressKey(req.ip || req.socket.remoteAddress || 'unknown');

function reject(res: Response, retryAfter: number): never {
  res.setHeader('Retry-After', String(retryAfter));
  fail(429, 'RATE_LIMITED', `Too many requests. Try again in ${retryAfter} s.`);
}

/** Runs before authentication: caps every address, including anonymous and failed-auth traffic. */
@Injectable()
export class AddressRateGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly limiter: RateLimiter) {}
  canActivate(ctx: ExecutionContext): boolean {
    const bucket = this.reflector.getAllAndOverride<Bucket | false | undefined>(RATE_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (bucket === false) return true;
    const req = ctx.switchToHttp().getRequest<Request>(), res = ctx.switchToHttp().getResponse<Response>();
    const address = clientAddress(req);
    let wait = this.limiter.hit('ip', address);
    if (!wait && (bucket === 'login' || bucket === 'public')) wait = this.limiter.hit(bucket, address);
    if (wait) reject(res, wait);
    return true;
  }
}

/** Runs after SessionGuard: per-actor limits, so one account cannot flood from many addresses. */
@Injectable()
export class ActorRateGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly limiter: RateLimiter) {}
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request & { skinTandemIdentity?: { actor: string } }>();
    const actor = req.skinTandemIdentity?.actor;
    if (!actor) return true;
    const override = this.reflector.getAllAndOverride<Bucket | false | undefined>(RATE_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (override === false) return true;
    const write = !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase());
    let wait = this.limiter.hit(write ? 'write' : 'read', actor);
    if (!wait && (override === 'sync' || override === 'message' || override === 'report')) wait = this.limiter.hit(override, actor);
    if (wait) reject(ctx.switchToHttp().getResponse<Response>(), wait);
    return true;
  }
}
