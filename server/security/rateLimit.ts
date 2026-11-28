import type { NextFunction, Request, Response } from "express";

type Bucket = { count: number; resetAt: number };

/**
 * Fixed-window in-memory rate limiter. Suitable for a single instance; for
 * multiple instances replace the Map with a shared store (documented limitation).
 */
export class RateLimiter {
  private buckets = new Map<string, Bucket>();
  constructor(
    private readonly limit: number,
    private readonly windowMs: number
  ) {}

  check(key: string, now = Date.now()): { allowed: boolean; retryAfterMs: number } {
    let bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + this.windowMs };
      this.buckets.set(key, bucket);
      if (this.buckets.size > 10_000) this.sweep(now);
    }
    bucket.count += 1;
    return {
      allowed: bucket.count <= this.limit,
      retryAfterMs: Math.max(0, bucket.resetAt - now),
    };
  }

  private sweep(now: number) {
    this.buckets.forEach((b, k) => {
      if (b.resetAt <= now) this.buckets.delete(k);
    });
  }
}

function clientKey(req: Request) {
  const fwd = req.headers["x-forwarded-for"];
  const ip = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(",")[0]?.trim() || req.ip || "unknown";
  return ip;
}

export function rateLimitMiddleware(limiter: RateLimiter, scope: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const { allowed, retryAfterMs } = limiter.check(`${scope}:${clientKey(req)}`);
    if (allowed) return next();
    res.setHeader("Retry-After", Math.ceil(retryAfterMs / 1000).toString());
    res.status(429).json({ error: "Too many requests. Please wait and try again." });
  };
}

/** Per-user limiter for the agent (model calls cost credits). */
export const agentLimiter = new RateLimiter(20, 60_000);
export const apiLimiter = new RateLimiter(240, 60_000);
