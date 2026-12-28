/**
 * Shared request guard and headers used by the ops API routes. Subscription billing
 * itself lives in ./service.ts (Razorpay) and ./catalog.ts (plans).
 */
import { clientIpFromRequest } from "@/lib/security/auth";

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
  const own = enforceSameOrigin(req);
  if (!own.ok) return own;

  // Per-IP sliding-window rate limit (20 billing mutations / 60s). CF-Connecting-IP first: on Cloudflare the
  // caller can prepend their own X-Forwarded-For entries, so keying on that let anyone dodge the limit.
  const ip = clientIpFromRequest(req);
  const now = Date.now();
  const windowMs = 60_000;
  if (rateBuckets.size > 5_000) {
    for (const [k, v] of rateBuckets) if (!v.some((t) => now - t < windowMs)) rateBuckets.delete(k);
  }
  const hits = (rateBuckets.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= 20) {
    return { ok: false, status: 429, error: "Too many requests. Please wait a minute and retry." };
  }
  hits.push(now);
  rateBuckets.set(ip, hits);
  return { ok: true };
}

/** Blocks browser requests sent from another site. */
export function enforceSameOrigin(req: Request): { ok: true } | { ok: false; status: number; error: string } {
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
  return { ok: true };
}
