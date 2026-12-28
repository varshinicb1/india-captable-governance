import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { isCredentialAuthPath, isPublicApi, proxy } from "@/proxy";
import { resetRateLimits } from "@/lib/security/rate-limit";

describe("API session gate", () => {
  it("classifies public API routes", () => {
    for (const p of ["/api/auth/login", "/api/health", "/api/health/ready", "/api/share/abc", "/api/files/signed", "/api/billing/webhook"]) {
      expect(isPublicApi(p)).toBe(true);
    }
    for (const p of ["/api/startups", "/api/files/123", "/api/compliance/erasure", "/api/ops/hr", "/api/metrics", "/api/stream", "/api/healthz-admin"]) {
      expect(isPublicApi(p)).toBe(false);
    }
  });

  it("rejects private API calls without a session cookie and lets public ones through", () => {
    const blocked = proxy(new NextRequest("http://localhost/api/startups"));
    expect(blocked.status).toBe(401);
    const open = proxy(new NextRequest("http://localhost/api/health/live"));
    expect(open.status).toBe(200);
    const withCookie = proxy(new NextRequest("http://localhost/api/startups", { headers: { cookie: "stakethread_session=x" } }));
    expect(withCookie.status).toBe(200);
  });
});

describe("signed-out app screens redirect server-side", () => {
  it("sends /practice, /me, /investor and /requests to /auth with a 307", () => {
    for (const p of ["/practice", "/me", "/investor", "/investor/acme", "/requests", "/dashboard", "/books/acme", "/books/acme/gst"]) {
      const res = proxy(new NextRequest(`http://localhost${p}`));
      expect(res.status).toBe(307);
      const loc = new URL(res.headers.get("location")!);
      expect(loc.pathname).toBe("/auth");
      expect(loc.searchParams.get("next")).toBe(p);
    }
    // Look-alike public paths are not caught by the prefix match.
    expect(proxy(new NextRequest("http://localhost/meetings-guide")).status).toBe(200);
  });
});

describe("auth rate limits (live report: sign-out needed several clicks)", () => {
  const hit = (path: string, method = "GET", ip = "203.0.113.9") =>
    proxy(new NextRequest(`http://localhost${path}`, { method, headers: { cookie: "stakethread_session=x", "cf-connecting-ip": ip, origin: "http://localhost" } }));

  it("only password, code and token endpoints share the strict sign-in bucket", () => {
    for (const p of ["/api/auth/login", "/api/auth/register", "/api/auth/password/reset", "/api/auth/mfa/challenge", "/api/auth/google/callback"]) {
      expect(isCredentialAuthPath(p)).toBe(true);
    }
    for (const p of ["/api/auth/me", "/api/auth/sessions", "/api/auth/sessions/abc", "/api/auth/logout", "/api/startups"]) {
      expect(isCredentialAuthPath(p)).toBe(false);
    }
  });

  it("browsing quickly (many /api/auth/me reads) never blocks sign-out or sign-in", () => {
    resetRateLimits();
    const ip = "203.0.113.20";
    for (let i = 0; i < 60; i++) expect(hit("/api/auth/me", "GET", ip).status).toBe(200);
    expect(hit("/api/auth/logout", "POST", ip).status).toBe(200);
    expect(hit("/api/auth/login", "POST", ip).status).toBe(200);
  });

  it("sign-out is never rate limited, even after the sign-in bucket is spent", () => {
    resetRateLimits();
    const ip = "203.0.113.30";
    let blocked = false;
    for (let i = 0; i < 40; i++) if (hit("/api/auth/login", "POST", ip).status === 429) blocked = true;
    expect(blocked).toBe(true);
    for (let i = 0; i < 10; i++) expect(hit("/api/auth/logout", "POST", ip).status).toBe(200);
  });
});
