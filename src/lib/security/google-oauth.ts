import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { hashPassword, isDemoSignInEnabled, resolveServerSecret, safeRedirectPath, shouldUseSecureCookies } from "./auth";

export { isDemoSignInEnabled };
import { DEMO_GOOGLE_PROFILES, type DemoGoogleProfile } from "./google-profiles";

export { DEMO_GOOGLE_PROFILES, type DemoGoogleProfile };

export const GOOGLE_OAUTH_COOKIE = "stakethread_google_oauth";
const OAUTH_STATE_TTL_SEC = 600; // 10 minutes

function getOAuthSigningSecret(): Buffer {
  return resolveServerSecret("google-oauth");
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}

export function resolveAppOrigin(req: Request): string {
  const configured = process.env.APP_BASE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const host = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || req.headers.get("host")?.trim();
  if (host) {
    const scheme = proto || (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
    return `${scheme}://${host}`;
  }
  return new URL(req.url).origin;
}

export function buildGoogleCallbackUrl(req: Request): string {
  return `${resolveAppOrigin(req)}/api/auth/google/callback`;
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier, "ascii").digest("base64url");
  return { codeVerifier, codeChallenge };
}

export interface GoogleOAuthStateData {
  state: string;
  nonce: string;
  codeVerifier: string;
  returnTo: string;
  exp: number;
  /** Set when this sign-in is for a client portal (/<f>/<c>), not a workspace account. */
  portal?: { f: string; c: string };
}

export function createOAuthStateCookieValue(returnTo = "/portal", portal?: { f: string; c: string }): {
  cookieValue: string;
  state: string;
  nonce: string;
  codeChallenge: string;
} {
  const state = crypto.randomBytes(24).toString("base64url");
  const nonce = crypto.randomBytes(24).toString("base64url");
  const { codeVerifier, codeChallenge } = generatePkcePair();
  const safeReturnTo = safeRedirectPath(returnTo, "/dashboard");

  const payload: GoogleOAuthStateData = {
    state,
    nonce,
    codeVerifier,
    returnTo: safeReturnTo,
    exp: Math.floor(Date.now() / 1000) + OAUTH_STATE_TTL_SEC,
    ...(portal ? { portal } : {}),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getOAuthSigningSecret()).update(encoded, "utf8").digest("base64url");

  return { cookieValue: `${encoded}.${sig}`, state, nonce, codeChallenge };
}

export function verifyOAuthStateCookieValue(
  cookieValue: string | null | undefined,
  returnedState: string | null | undefined,
): { ok: true; data: GoogleOAuthStateData } | { ok: false; error: string } {
  if (!cookieValue || !returnedState) {
    return { ok: false, error: "Missing OAuth state cookie or callback state parameter." };
  }
  const dot = cookieValue.indexOf(".");
  if (dot <= 0) return { ok: false, error: "Malformed OAuth state cookie." };
  const encoded = cookieValue.slice(0, dot);
  const sig = cookieValue.slice(dot + 1);
  const expectedSig = crypto.createHmac("sha256", getOAuthSigningSecret()).update(encoded, "utf8").digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, error: "Invalid OAuth state signature." };
  }

  let parsed: GoogleOAuthStateData;
  try {
    parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as GoogleOAuthStateData;
  } catch {
    return { ok: false, error: "Corrupted OAuth state payload." };
  }

  if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
    return { ok: false, error: "OAuth state expired. Please restart Google sign-in." };
  }

  const stateA = Buffer.from(parsed.state, "utf8");
  const stateB = Buffer.from(returnedState, "utf8");
  if (stateA.length !== stateB.length || !crypto.timingSafeEqual(stateA, stateB)) {
    return { ok: false, error: "OAuth state mismatch (possible CSRF attempt)." };
  }

  return { ok: true, data: parsed };
}

export function buildOAuthStateCookieHeader(cookieValue: string): string {
  const secure = shouldUseSecureCookies() ? "; Secure" : "";
  return `${GOOGLE_OAUTH_COOKIE}=${encodeURIComponent(cookieValue)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${OAUTH_STATE_TTL_SEC}${secure}`;
}

export function clearOAuthStateCookieHeader(): string {
  return `${GOOGLE_OAUTH_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`;
}

export function buildGoogleAuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  nonce: string;
  codeChallenge: string;
}): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", params.state);
  url.searchParams.set("nonce", params.nonce);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

export async function exchangeGoogleAuthCode(params: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): Promise<{ accessToken: string }> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  const body = new URLSearchParams({
    code: params.code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: params.redirectUri,
    grant_type: "authorization_code",
    code_verifier: params.codeVerifier,
  });

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`Google token exchange failed (HTTP ${res.status})`);
  }
  const json = (await res.json()) as { access_token?: string };
  if (!json.access_token) throw new Error("Google token response missing access_token");
  return { accessToken: json.access_token };
}

export interface GoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture: string | null;
}

export async function fetchGoogleUserInfo(accessToken: string): Promise<GoogleProfile> {
  const res = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`Google userinfo fetch failed (HTTP ${res.status})`);
  }
  const j = (await res.json()) as {
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  };
  if (!j.sub || !j.email) throw new Error("Google profile missing required sub or email");
  return {
    sub: j.sub,
    email: j.email.trim().toLowerCase(),
    emailVerified: Boolean(j.email_verified),
    name: j.name?.trim() || j.email.split("@")[0] || "Google User",
    picture: j.picture ?? null,
  };
}

/**
 * Finds or creates the account for a verified Google identity.
 *  - A Google `sub` match always wins.
 *  - Otherwise we link to an existing account with the same email. Google has proven the person owns the
 *    mailbox, so if that account's email was never verified we also replace its password with a random one
 *    and sign out its sessions: whoever registered it first without verifying can't keep a way in.
 *  - Never changes roles or organisation membership.
 */
export async function upsertGoogleUser(input: {
  email: string;
  name: string;
  googleSub: string;
  avatarUrl?: string | null;
  authProvider: "google" | "google-sandbox";
}) {
  const db = await getDb();
  const email = input.email.trim().toLowerCase();
  if (input.authProvider === "google") {
    const { retireSandboxAccount } = await import("@/lib/access/accounts");
    await retireSandboxAccount(email);
  }

  const [bySub] = await db
    .select()
    .from(schema.workspaceUsers)
    .where(eq(schema.workspaceUsers.googleSub, input.googleSub))
    .limit(1);

  const [existing] = bySub
    ? [bySub]
    : await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.email, email)).limit(1);

  if (existing?.deletedAt) {
    throw new Error("This account has been deleted.");
  }

  if (existing) {
    if (input.authProvider === "google-sandbox" && existing.authProvider !== "google-sandbox") {
      throw new Error("Demo sign-in can't be used for a real account. Sign in with your password or Google.");
    }
    const unverifiedTakeover = !bySub && !existing.emailVerifiedAt && input.authProvider === "google";
    const [updated] = await db
      .update(schema.workspaceUsers)
      .set({
        name: existing.name || input.name,
        googleSub: input.googleSub,
        authProvider: existing.authProvider === "password" && !unverifiedTakeover ? "password" : input.authProvider,
        avatarUrl: input.avatarUrl !== undefined && input.avatarUrl !== null ? input.avatarUrl : existing.avatarUrl,
        emailVerifiedAt: existing.emailVerifiedAt ?? new Date(),
        ...(unverifiedTakeover
          ? {
              passwordHash: hashPassword(crypto.randomBytes(32).toString("base64url")),
              sessionVersion: existing.sessionVersion + 1,
              mfaEnabled: false,
              mfaSecretEnc: null,
              mfaRecoveryCodes: [],
            }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.workspaceUsers.id, existing.id))
      .returning();
    return { user: updated!, created: false, securedUnverifiedAccount: unverifiedTakeover };
  }

  // Random unguessable password: password sign-in stays blocked until the user sets one.
  const randomPassword = crypto.randomBytes(32).toString("base64url");
  const [created] = await db
    .insert(schema.workspaceUsers)
    .values({
      email,
      name: input.name,
      role: "member",
      authProvider: input.authProvider,
      googleSub: input.googleSub,
      avatarUrl: input.avatarUrl ?? null,
      firmName: "",
      passwordHash: hashPassword(randomPassword),
      emailVerifiedAt: new Date(),
      mfaEnabled: false,
      sessionVersion: 1,
    })
    .returning();

  return { user: created!, created: true, securedUnverifiedAccount: false };
}
