export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtSec: number;
  retryAfterSec: number;
}

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
}

const g = globalThis as unknown as { __rateLimitStore?: Map<string, number[]> };
const buckets = (g.__rateLimitStore ??= new Map<string, number[]>());

/** Sliding-window in-memory rate limiter suitable for edge/node instances with standard X-RateLimit headers. */
export function checkRateLimit(key: string, opts: RateLimitOptions, nowMs = Date.now()): RateLimitResult {
  const cutoff = nowMs - opts.windowMs;
  const existing = buckets.get(key) ?? [];
  const valid = existing.filter((ts) => ts > cutoff);

  if (valid.length >= opts.limit) {
    buckets.set(key, valid);
    const oldest = valid[0] ?? nowMs;
    const retryAfterMs = Math.max(1000, oldest + opts.windowMs - nowMs);
    return {
      allowed: false,
      limit: opts.limit,
      remaining: 0,
      resetAtSec: Math.ceil((oldest + opts.windowMs) / 1000),
      retryAfterSec: Math.ceil(retryAfterMs / 1000),
    };
  }

  valid.push(nowMs);
  buckets.set(key, valid);
  // Prevent unbounded memory growth across ephemeral clients
  if (buckets.size > 5000) {
    for (const [k, list] of buckets.entries()) {
      if (list.length === 0 || (list[list.length - 1] ?? 0) <= cutoff) buckets.delete(k);
    }
  }

  const oldest = valid[0] ?? nowMs;
  return {
    allowed: true,
    limit: opts.limit,
    remaining: Math.max(0, opts.limit - valid.length),
    resetAtSec: Math.ceil((oldest + opts.windowMs) / 1000),
    retryAfterSec: 0,
  };
}

export function rateLimitHeaders(res: RateLimitResult): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(res.limit),
    "X-RateLimit-Remaining": String(res.remaining),
    "X-RateLimit-Reset": String(res.resetAtSec),
  };
  if (!res.allowed && res.retryAfterSec > 0) {
    headers["Retry-After"] = String(res.retryAfterSec);
  }
  return headers;
}

export function resetRateLimits(): void {
  buckets.clear();
}
