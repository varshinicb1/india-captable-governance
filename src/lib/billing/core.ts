/**
 * Shared request guard and headers used by the ops API routes. Subscription billing
 * itself lives in ./service.ts (Razorpay) and ./catalog.ts (plans).
 */
export const BILLING_NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
  "X-Content-Type-Options": "nosniff",
} as const;

const rateBuckets = new Map<string, number[]>();

/**
 * Enforces CSRF Origin/Sec-Fetch-Site validation and sliding-window per-IP rate limiting
 * on state-changing endpoints.
 */
export function enforceBillingMutationGuard(req: Request): { ok: true } | { ok: false; status: number; error: string } {
  // 1. CSRF check: block cross-site browser mutations
  const fetchSite = req.headers.get("sec-fetch-site")?.toLowerCase();
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "same-site" && fetchSite !== "none") {
    return { ok: false, status: 403, error: "Cross-origin billing mutation blocked (CSRF protection)." };
  }
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost !== host.toLowerCase()) {
        return { ok: false, status: 403, error: "Origin mismatch blocked (CSRF protection)." };
      }
    } catch {
      return { ok: false, status: 403, error: "Malformed Origin header." };
    }
  }

  // 2. Per-IP sliding-window rate limit (20 billing mutations / 60s)
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "local";
  const now = Date.now();
  const windowMs = 60_000;
  const hits = (rateBuckets.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= 20) {
    return { ok: false, status: 429, error: "Too many requests. Please wait a minute and retry." };
  }
  hits.push(now);
  rateBuckets.set(ip, hits);
  return { ok: true };
}
