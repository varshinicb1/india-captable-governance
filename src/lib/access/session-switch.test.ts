import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { readCookie } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import { GET as portfolioGet } from "@/app/api/investor/route";
import { SESSION_COOKIE_NAME } from "@/lib/security/auth";

/**
 * Live report (2026-12-05): an investor signed up, signed out (slowly), and then a company user signing in on the
 * same browser got the investor view. The server side must treat each sign-in as its own account: the old session
 * is dead after logout and after a new sign-in, and the new session answers only with the new account's role.
 */

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-session-switch-"));
const json = { "content-type": "application/json" };
const PASSWORD = "Str0ngPassphrase!";
const ip = () => `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  delete (globalThis as { __db?: unknown }).__db;
  await getDb();
}, 60_000);

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

/** A tiny one-browser cookie jar: it holds only the latest session cookie, like a real browser. */
function browser() {
  let cookie: string | null = null;
  const take = (res: Response) => {
    const all = res.headers.getSetCookie();
    for (const c of all) {
      const first = c.split(";")[0] ?? "";
      if (!first.startsWith(`${SESSION_COOKIE_NAME}=`)) continue;
      cookie = /Max-Age=0/i.test(c) || first.length === SESSION_COOKIE_NAME.length + 1 ? null : first;
    }
    return res;
  };
  const req = (url: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set("x-forwarded-for", ip());
    if (cookie) headers.set("cookie", cookie);
    return new Request(`http://localhost${url}`, { ...init, headers });
  };
  return { req, take, get cookie() { return cookie; } };
}

async function register(b: ReturnType<typeof browser>, body: Record<string, unknown>) {
  const res = b.take(await registerPost(b.req("/api/auth/register", { method: "POST", headers: json, body: JSON.stringify({ password: PASSWORD, acceptTerms: true, ...body }) })));
  expect(res.status, await res.clone().text()).toBe(201);
}

async function me(b: ReturnType<typeof browser>) {
  const res = await meGet(b.req("/api/auth/me"));
  return { res, body: (await res.json()) as { authenticated: boolean; user: { email: string; role: string } | null; organisations?: { kind: string }[]; companies?: { role: string }[] } };
}

describe("switching accounts on one browser", () => {
  it("investor signs out, company user signs in: the company user is never treated as an investor", async () => {
    // The company user exists already (signed up elsewhere).
    const elsewhere = browser();
    await register(elsewhere, { email: "cora.founder@example.com", name: "Cora Founder", accountType: "company", organisationName: "Cora Tech Pvt Ltd" });

    const b = browser();
    await register(b, { email: "ivy.investor@example.com", name: "Ivy Investor", accountType: "investor" });
    const investorCookie = b.cookie!;
    expect((await me(b)).body.user?.role).toBe("investor");

    const started = Date.now();
    const out = b.take(await logoutPost(b.req("/api/auth/logout", { method: "POST" })));
    expect(out.status).toBe(200);
    expect(Date.now() - started).toBeLessThan(2000);
    // Clear-Site-Data "cache" made Chrome hold sign-out for 10-15 s; it must not come back.
    expect(out.headers.get("clear-site-data")).toBeNull();
    expect(out.headers.get("cache-control")).toContain("no-store");
    expect(b.cookie).toBeNull();
    expect((await me(b)).body.authenticated).toBe(false);

    // The old investor cookie is dead server-side, even if something replays it.
    const replay = await meGet(new Request("http://localhost/api/auth/me", { headers: { cookie: investorCookie } }));
    expect(((await replay.json()) as { authenticated: boolean }).authenticated).toBe(false);

    const login = b.take(await loginPost(b.req("/api/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email: "cora.founder@example.com", password: PASSWORD }) })));
    expect(login.status).toBe(200);
    const { res, body } = await me(b);
    expect(body.user?.email).toBe("cora.founder@example.com");
    expect(body.user?.role).toBe("founder");
    expect(body.organisations?.map((o) => o.kind)).toEqual(["company"]);
    expect((body.companies ?? []).some((c) => c.role === "investor")).toBe(false);
    expect(res.headers.get("cache-control")).toContain("private");
    expect(res.headers.get("vary")?.toLowerCase()).toContain("cookie");

    // The investor API has nothing for the founder.
    const inv = await portfolioGet(b.req("/api/investor"));
    if (inv.status === 200) {
      const j = (await inv.json()) as { companies?: unknown[]; items?: unknown[] };
      expect(j.companies ?? j.items ?? []).toHaveLength(0);
    } else {
      expect([401, 403, 404]).toContain(inv.status);
    }
  });

  it("signing in over a still-live session (logout never finished) ends the old session", async () => {
    const b = browser();
    await register(b, { email: "ivy.two@example.com", name: "Ivy Two", accountType: "investor" });
    const investorCookie = b.cookie!;
    // No logout: straight to signing in as someone else on the same browser.
    const login = b.take(await loginPost(b.req("/api/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email: "cora.founder@example.com", password: PASSWORD }) })));
    expect(login.status).toBe(200);
    expect(b.cookie).not.toBe(investorCookie);
    expect((await me(b)).body.user?.role).toBe("founder");
    const replay = await meGet(new Request("http://localhost/api/auth/me", { headers: { cookie: investorCookie } }));
    expect(((await replay.json()) as { authenticated: boolean }).authenticated).toBe(false);
  });
});
