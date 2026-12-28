import { NextResponse, type NextRequest } from "next/server";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { checkRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";
import { metrics } from "@/lib/resilience/metrics";

const SECURITY_HEADERS: Record<string, string> = {
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy":
    'camera=(), microphone=(), geolocation=(), browsing-topics=(), payment=(self "https://api.razorpay.com" "https://checkout.razorpay.com")',
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
};

const PROTECTED_ROUTES = [
  "/dashboard",
  "/approve",
  "/automations",
  "/letterhead",
  "/studio",
  "/templates",
  "/org",
  "/boardroom",
  "/calendar",
  "/books",
  "/hr",
  "/contractors",
  "/invoices",
  "/finance",
  "/capital",
  "/startups",
  "/import",
  "/filings",
  "/founder",
  "/compliance",
  "/audit",
  "/portal",
  "/account",
  "/settings",
  "/billing",
  "/partners/dashboard",
  // Personal and practice homes: each page also checks the session, but without these entries a signed-out
  // visitor got a 200 shell and a client-side bounce to /auth instead of a 307 like every other app screen.
  "/practice",
  "/me",
  "/investor",
  "/requests",
];

/**
 * API routes reachable without a session. Everything else under /api requires the
 * session cookie here, and each route still verifies the session and permissions itself.
 */
const PUBLIC_API_PREFIXES = [
  "/api/auth/",
  "/api/health",
  // Browser error reports (no session needed, so sign-in page errors are seen too).
  "/api/client-error",
  "/api/share/",
  // One-time director disclosure links (MBP-1 / DIR-8): the token is the credential.
  "/api/disclose/",
  "/api/files/signed",
  "/api/billing/webhook",
  // Leegality e-sign callbacks: the route checks the HMAC and re-reads the document from Leegality.
  "/api/esign/leegality/webhook",
  "/api/billing/status",
  "/api/invitations/",
  // Public REST API and calendar feeds: each route checks its own API key or feed token.
  "/api/v1/",
  // E-sign links for directors and members without an account; the token is checked by the route.
  "/api/sign/",
  // Client portals (/<firm>/<client>): each route checks its own portal session or signed link.
  "/api/client-portal/",
  // Daily reminder job: checks its own bearer token (derived from SESSION_SECRET).
  "/api/notifications/cron",
  // One-click unsubscribe from emails: a signed per-user token, and it can only turn email alerts off.
  "/api/notifications/unsubscribe",
  // Desktop app install scripts (/install.sh, /install/windows.ps1): public text, no data.
  "/api/desktop-install/",
];

/**
 * Auth endpoints that take a password, code or token: these share the strict per-IP bucket against guessing.
 * Session reads (/api/auth/me, /api/auth/sessions) run on every page change and use the normal API bucket,
 * so browsing quickly can never starve sign-in or sign-out.
 */
const SESSION_READ_PATHS = ["/api/auth/me", "/api/auth/sessions", "/api/auth/logout"];
export function isCredentialAuthPath(pathname: string): boolean {
  if (!pathname.startsWith("/api/auth/")) return false;
  return !SESSION_READ_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function isPublicApi(pathname: string): boolean {
  return PUBLIC_API_PREFIXES.some((p) =>
    p.endsWith("/") ? pathname.startsWith(p) : pathname === p || pathname.startsWith(`${p}/`),
  );
}

function getClientIp(req: NextRequest): string {
  // On Cloudflare the client can prepend its own X-Forwarded-For entries, so trust
  // CF-Connecting-IP first; otherwise rotating a fake header would dodge rate limits.
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return req.headers.get("x-real-ip") ?? "127.0.0.1";
}

/** Lets a Prometheus scraper read /api/metrics with `Authorization: Bearer $METRICS_TOKEN`. */
function hasMetricsToken(req: NextRequest, pathname: string): boolean {
  const expected = process.env.METRICS_TOKEN;
  if (pathname !== "/api/metrics" || !expected || expected.length < 16) return false;
  const got = req.headers.get("authorization") ?? "";
  const want = `Bearer ${expected}`;
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

export function proxy(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") || crypto.randomUUID();
  const pathname = req.nextUrl.pathname;

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-request-id", requestId);

  const attachCommon = (res: NextResponse) => {
    res.headers.set("x-request-id", requestId);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
      if (!res.headers.has(k)) res.headers.set(k, v);
    }
    return res;
  };

  // Require an active session cookie before opening any internal workspace portal screen
  const isProtected = PROTECTED_ROUTES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  if (isProtected) {
    const sessionCookie = req.cookies.get("stakethread_session")?.value;
    if (!sessionCookie) {
      const loginUrl = req.nextUrl.clone();
      loginUrl.pathname = "/auth";
      loginUrl.searchParams.set("next", `${pathname}${req.nextUrl.search}`);
      return attachCommon(NextResponse.redirect(loginUrl));
    }
  }

  if (pathname.startsWith("/api/")) {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.allowed) {
      metrics.incSecurityBlock("csrf_origin");
      metrics.incHttp(pathname, 403);
      return attachCommon(
        NextResponse.json(
          { error: "Cross-origin mutating request rejected by CSRF protection", detail: csrf.reason },
          { status: 403 },
        ),
      );
    }

    if (!isPublicApi(pathname) && !req.cookies.get("stakethread_session")?.value && !hasMetricsToken(req, pathname)) {
      metrics.incSecurityBlock("unauthenticated_api");
      metrics.incHttp(pathname, 401);
      return attachCommon(
        NextResponse.json({ error: "Sign in to continue." }, { status: 401, headers: { "Cache-Control": "no-store" } }),
      );
    }

    // Signing out only ever lowers access, so it is never rate limited: a 429 here left people signed in
    // while the screen said they were out, and they had to click again after the window reset.
    const isProbe =
      pathname.startsWith("/api/health") || pathname === "/api/metrics" || pathname === "/api/stream" || pathname === "/api/auth/logout";
    if (!isProbe) {
      const ip = getClientIp(req);
      const isAuth = isCredentialAuthPath(pathname);
      const limitCfg = isAuth
        ? { limit: Number(process.env.RATE_LIMIT_AUTH_PER_MIN ?? 30), windowMs: 60_000 }
        : { limit: Number(process.env.RATE_LIMIT_API_PER_MIN ?? 240), windowMs: 60_000 };
      const rl = checkRateLimit(`${isAuth ? "auth" : "api"}:${ip}`, limitCfg);
      const rlHeaders = rateLimitHeaders(rl);
      if (!rl.allowed) {
        metrics.incSecurityBlock("rate_limit");
        metrics.incHttp(pathname, 429);
        const res = NextResponse.json(
          { error: "Rate limit exceeded. Please slow down and retry after the reset window." },
          { status: 429, headers: rlHeaders },
        );
        return attachCommon(res);
      }
      metrics.incHttp(pathname, 200);
      const res = NextResponse.next({ request: { headers: requestHeaders } });
      for (const [k, v] of Object.entries(rlHeaders)) res.headers.set(k, v);
      return attachCommon(res);
    }
  }

  return attachCommon(NextResponse.next({ request: { headers: requestHeaders } }));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
