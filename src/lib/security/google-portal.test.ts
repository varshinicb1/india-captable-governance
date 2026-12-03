import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  buildGoogleAuthorizeUrl,
  createOAuthStateCookieValue,
  generatePkcePair,
  verifyOAuthStateCookieValue,
} from "./google-oauth";
import { getDb } from "@/db";
import { readCookie } from "@/test/session";
import { GET as googleInitGet } from "@/app/api/auth/google/route";
import { POST as googleDemoPost } from "@/app/api/auth/google/demo/route";
import { GET as authMeGet } from "@/app/api/auth/me/route";
import { PATCH as profilePatch } from "@/app/api/auth/profile/route";
import { POST as passwordPost } from "@/app/api/auth/password/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-google-portal-test-"));

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
}, 60_000);

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Google OAuth 2.0 PKCE & signed state verification", () => {
  it("generates S256 PKCE pairs and validates signed state cookies while rejecting mismatches or tampering", () => {
    const pkce = generatePkcePair();
    expect(pkce.codeVerifier.length).toBeGreaterThanOrEqual(40);
    expect(pkce.codeChallenge.length).toBeGreaterThanOrEqual(40);
    expect(pkce.codeChallenge).not.toBe(pkce.codeVerifier);

    const created = createOAuthStateCookieValue("/portal");
    const ok = verifyOAuthStateCookieValue(created.cookieValue, created.state);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.data.returnTo).toBe("/portal");
      expect(ok.data.codeVerifier.length).toBeGreaterThan(20);
    }

    // Mismatched state parameter -> rejected
    const mismatch = verifyOAuthStateCookieValue(created.cookieValue, "forged-state");
    expect(mismatch.ok).toBe(false);

    // Tampered HMAC signature -> rejected
    const tampered = verifyOAuthStateCookieValue(`${created.cookieValue}x`, created.state);
    expect(tampered.ok).toBe(false);

    // Missing cookie -> rejected
    expect(verifyOAuthStateCookieValue(null, created.state).ok).toBe(false);

    const authUrl = buildGoogleAuthorizeUrl({
      clientId: "test-client-id.apps.googleusercontent.com",
      redirectUri: "https://example.com/api/auth/google/callback",
      state: created.state,
      nonce: created.nonce,
      codeChallenge: created.codeChallenge,
    });
    const parsed = new URL(authUrl);
    expect(parsed.origin).toBe("https://accounts.google.com");
    expect(parsed.searchParams.get("code_challenge_method")).toBe("S256");
    expect(parsed.searchParams.get("state")).toBe(created.state);
    expect(parsed.searchParams.get("nonce")).toBe(created.nonce);
  });

  it("reports sandbox mode when Google env vars are unset and redirects to Google OAuth when configured", async () => {
    const unconfRes = await googleInitGet(
      new Request("http://localhost:3012/api/auth/google?format=json", {
        headers: { accept: "application/json" },
      }),
    );
    expect(unconfRes.status).toBe(200);
    const unconfJson = (await unconfRes.json()) as { configured: boolean; mode: string; callbackUrl: string };
    expect(unconfJson.configured).toBe(false);
    expect(unconfJson.mode).toBe("sandbox");
    expect(unconfJson.callbackUrl).toBe("http://localhost:3012/api/auth/google/callback");

    process.env.GOOGLE_CLIENT_ID = "demo-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "demo-client-secret";
    try {
      const liveRes = await googleInitGet(new Request("http://localhost:3012/api/auth/google?returnTo=/portal"));
      expect(liveRes.status).toBe(307);
      const location = liveRes.headers.get("location") ?? "";
      expect(location).toContain("https://accounts.google.com/o/oauth2/v2/auth");
      expect(location).toContain("code_challenge_method=S256");
      expect(liveRes.headers.get("set-cookie")).toContain("stakethread_google_oauth=");
    } finally {
      delete process.env.GOOGLE_CLIENT_ID;
      delete process.env.GOOGLE_CLIENT_SECRET;
    }
  });
});

describe("End-to-end demo sign-in, /api/auth/me, profile, backup password and logout", () => {
  it("signs up through the demo, can't self-assign roles, sets a password, signs out and back in", async () => {
    // 1. Demo sign-in joins the sample organisation as a CA/CS professional.
    const demoRes = await googleDemoPost(
      new Request("http://localhost:3012/api/auth/google/demo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Priya Menon", email: "priya.menon@example.demo" }),
      }),
    );
    expect(demoRes.status).toBe(200);
    const demoJson = (await demoRes.json()) as { authenticated: boolean; user: { email: string; authProvider: string } };
    expect(demoJson.authenticated).toBe(true);
    expect(demoJson.user.authProvider).toBe("google-sandbox");
    const cookie = readCookie(demoRes, "stakethread_session") ?? "";
    expect(cookie).toContain("stakethread_session=");

    // 2. /api/auth/me shows the organisation role and its permissions.
    const meRes = await authMeGet(new Request("http://localhost:3012/api/auth/me", { headers: { cookie } }));
    expect(meRes.status).toBe(200);
    const meJson = (await meRes.json()) as {
      authenticated: boolean;
      googleOAuthConfigured: boolean;
      user: { email: string };
      activeOrganisation: { role: string; permissions: string[] } | null;
    };
    expect(meJson.authenticated).toBe(true);
    expect(meJson.googleOAuthConfigured).toBe(false);
    expect(meJson.user.email).toBe("priya.menon@example.demo");
    expect(meJson.activeOrganisation?.role).toBe("professional");
    expect(meJson.activeOrganisation?.permissions).toContain("captable:write");
    expect(meJson.activeOrganisation?.permissions).not.toContain("billing:manage");

    // Anonymous callers see nothing about the workspace.
    const anonMe = (await (await authMeGet(new Request("http://localhost:3012/api/auth/me"))).json()) as Record<string, unknown>;
    expect(anonMe.authenticated).toBe(false);
    expect(anonMe.workspaceStats).toBeUndefined();

    // 3. Profile edits change the name, but a role in the body is ignored.
    const profRes = await profilePatch(
      new Request("http://localhost:3012/api/auth/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ name: "Priya Menon, ACS", title: "Company Secretary", role: "owner" }),
      }),
    );
    expect(profRes.status).toBe(200);
    const profJson = (await profRes.json()) as { ok: boolean; user: { name: string; title: string; role: string } };
    expect(profJson.user.name).toBe("Priya Menon, ACS");
    expect(profJson.user.title).toBe("Company Secretary");
    expect(profJson.user.role).not.toBe("owner");

    // 4. Weak passwords are refused; a strong one is accepted on a fresh Google session.
    const weak = await passwordPost(
      new Request("http://localhost:3012/api/auth/password", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ newPassword: "password123" }),
      }),
    );
    expect(weak.status).toBe(400);
    const pwRes = await passwordPost(
      new Request("http://localhost:3012/api/auth/password", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ newPassword: "BackupStrong#2026" }),
      }),
    );
    expect(pwRes.status).toBe(200);

    // 5. Logout revokes the session server-side: replaying the old cookie no longer works.
    const outRes = await logoutPost(new Request("http://localhost:3012/api/auth/logout", { method: "POST", headers: { cookie } }));
    expect(outRes.status).toBe(200);
    expect(outRes.headers.get("set-cookie")).toContain("Max-Age=0");
    const replay = (await (await authMeGet(new Request("http://localhost:3012/api/auth/me", { headers: { cookie } }))).json()) as {
      authenticated: boolean;
    };
    expect(replay.authenticated).toBe(false);

    // 6. Email + new password signs back in.
    const loginRes = await loginPost(
      new Request("http://localhost:3012/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "priya.menon@example.demo", password: "BackupStrong#2026" }),
      }),
    );
    expect(loginRes.status).toBe(200);
    const loginJson = (await loginRes.json()) as { authenticated: boolean; user: { name: string } };
    expect(loginJson.authenticated).toBe(true);
    expect(loginJson.user.name).toBe("Priya Menon, ACS");
  });
});
