import crypto from "node:crypto";
import { and, eq, isNull, ne } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { logger } from "@/lib/logger";
import { decryptSecret, encryptSecret } from "./crypto";
import { normalizeLockoutKey } from "./lockout";
import { checkLockoutShared as checkLockout, clearLockoutShared as clearLockout, consumeRateLimit, peekRateLimit, pruneThrottle, recordFailureShared as recordFailedAttempt } from "./throttle";
import { verifyTotpCode } from "./totp";
import { normalizePassword } from "./password-policy";

const ACCOUNT_FAIL_PREFIX = "login-acct-fail:";
export const ACCOUNT_FAIL_LIMIT = 20;
const ACCOUNT_FAIL_WINDOW_MS = 15 * 60_000;

export const SESSION_COOKIE_NAME = "stakethread_session";
/** Absolute session lifetime. */
export const SESSION_TTL_SEC = 60 * 60 * 12; // 12 hours
/** Sessions idle for longer than this are rejected even before their absolute expiry. */
const SESSION_IDLE_TIMEOUT_SEC = Number(process.env.SESSION_IDLE_TIMEOUT_MIN ?? 120) * 60;
/** How often lastSeenAt is written (avoid a DB write per request). */
const LAST_SEEN_WRITE_INTERVAL_MS = 5 * 60_000;

/**
 * scrypt cost. 4096 (r=8) takes about 7 ms, which fits Cloudflare Workers' free-plan CPU limit (10 ms per
 * request). On hosts without that limit set PASSWORD_HASH_COST=16384 or higher. Older hashes keep working
 * because each stores its own parameters, and they're upgraded or downgraded on the next successful sign-in.
 */
const SCRYPT_N = (() => {
  const n = Number(process.env.PASSWORD_HASH_COST);
  return Number.isInteger(n) && n >= 4096 && n <= 1 << 20 && (n & (n - 1)) === 0 ? n : 4096;
})();
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const AUTH_AAD_SCOPE = "workspace-auth";

const DUMMY_SALT = Buffer.from("0123456789abcdef0123456789abcdef", "hex");
// Computed on first use rather than at module load, so cold starts don't pay for a hash nobody needs.
let dummyHash: Buffer | null = null;
function getDummyHash(): Buffer {
  dummyHash ??= crypto.scryptSync("constant-time-dummy-password-for-anti-enumeration", DUMMY_SALT, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return dummyHash;
}

const DEV_SESSION_SECRET = "sutraledger-local-dev-session-secret-replace-in-prod";
const g = globalThis as unknown as { __ephemeralSessionSecret?: string; __warnedSessionSecret?: boolean };

/**
 * Resolves the HMAC key for session tokens. In production we never fall back to the public dev
 * secret: without SESSION_SECRET we derive one from ENCRYPTION_MASTER_KEY, and failing that use a
 * random per-process secret (sessions then end on restart, but tokens can't be forged).
 */
export function resolveServerSecret(purpose: string): Buffer {
  let raw = process.env.SESSION_SECRET?.trim();
  if (!raw && process.env.NODE_ENV === "production") {
    const master = process.env.ENCRYPTION_MASTER_KEY?.trim();
    if (master) {
      raw = `derived-from-master:${master}`;
    } else {
      g.__ephemeralSessionSecret ??= crypto.randomBytes(32).toString("hex");
      raw = g.__ephemeralSessionSecret;
    }
    if (!g.__warnedSessionSecret) {
      g.__warnedSessionSecret = true;
      logger.warn("SESSION_SECRET is not set; using a derived or per-process secret. Set SESSION_SECRET in production.");
    }
  }
  return crypto
    .createHash("sha256")
    .update(`${purpose}:${raw || DEV_SESSION_SECRET}`, "utf8")
    .digest();
}

/** Demo sign-in is off in production unless explicitly enabled, because it signs people in without proving who they are. */
export function isDemoSignInEnabled(): boolean {
  if (process.env.ENABLE_DEMO_SIGNIN === "true") return true;
  if (process.env.ENABLE_DEMO_SIGNIN === "false") return false;
  return process.env.NODE_ENV !== "production";
}

/** Hashes the Unicode-normalised password, so it verifies whichever keyboard it's typed on later. */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(normalizePassword(password), salt, SCRYPT_KEYLEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P });
  return `scrypt:${SCRYPT_N}:${SCRYPT_R}:${SCRYPT_P}:${salt.toString("hex")}:${derived.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (!Number.isFinite(N) || N > 1 << 20 || r > 32 || p > 16) return false;
  const salt = Buffer.from(parts[4]!, "hex");
  const expected = Buffer.from(parts[5]!, "hex");
  const matches = (candidate: string) => {
    const actual = crypto.scryptSync(candidate, salt, expected.length, { N, r, p });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  };
  const normalized = normalizePassword(password);
  if (matches(normalized)) return true;
  // Hashes made before normalisation stored the raw text. Only non-ASCII passwords differ, so ASCII ones
  // never pay for a second hash.
  return normalized !== password && matches(password);
}

/** Whether a stored hash uses different parameters from the current ones and should be recomputed. */
export function passwordNeedsRehash(stored: string): boolean {
  const parts = stored.split(":");
  return parts[0] !== "scrypt" || Number(parts[1]) !== SCRYPT_N || Number(parts[2]) !== SCRYPT_R || Number(parts[3]) !== SCRYPT_P;
}

/** Performs constant-work scrypt against a dummy hash so unknown emails take the same time as known emails. */
export function runDummyPasswordWork(password: string): void {
  const actual = crypto.scryptSync(normalizePassword(password), DUMMY_SALT, SCRYPT_KEYLEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P });
  crypto.timingSafeEqual(actual, getDummyHash());
}

/** SHA-256 of a high-entropy random token. Used for every emailed token so the DB never holds usable secrets. */
export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

export function generateToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export interface SessionPayload {
  /** Server-side session id (user_sessions.id). */
  sid?: string;
  userId: string;
  email: string;
  name: string;
  role: string;
  mfaVerified: boolean;
  sessionVersion: number;
  exp: number;
}

function sign(data: string, purpose = "session"): string {
  return crypto.createHmac("sha256", resolveServerSecret(purpose)).update(data, "utf8").digest("base64url");
}

export function signSessionToken(payload: Omit<SessionPayload, "exp">, ttlSec = SESSION_TTL_SEC): string {
  const full: SessionPayload = { ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec };
  const data = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  return `${data}.${sign(data)}`;
}

/** Stateless signature + expiry check only. Use getActiveSessionFromRequest / getServerSession for authorization. */
export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token || token.length > 4096) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const data = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = sign(data);
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as SessionPayload;
    if (!parsed.userId || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookieHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) {
      try {
        return decodeURIComponent(rest.join("="));
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function shouldUseSecureCookies(): boolean {
  if (process.env.FORCE_SECURE_COOKIES === "true") return true;
  if (process.env.FORCE_SECURE_COOKIES === "false") return false;
  return process.env.NODE_ENV === "production";
}

export function buildSessionCookie(token: string, maxAgeSec = SESSION_TTL_SEC): string {
  const secure = shouldUseSecureCookies() ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
}

export function clearSessionCookie(): string {
  const secure = shouldUseSecureCookies() ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure}`;
}

export function clientIpFromRequest(req: Request): string {
  return (
    req.headers.get("cf-connecting-ip")?.trim() ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "local"
  );
}

type UserRow = typeof schema.workspaceUsers.$inferSelect;

/** Creates a server-side session row and returns the signed cookie token for it. */
export async function createUserSession(params: {
  user: Pick<UserRow, "id" | "email" | "name" | "role" | "sessionVersion">;
  mfaVerified: boolean;
  authMethod: string;
  req?: Request;
}): Promise<{ token: string; sessionId: string }> {
  const db = await getDb();
  // Signing in on a browser that still holds another session (same or different account): end that one,
  // so two accounts never overlap on one browser and the old cookie can't be replayed.
  const previous = params.req ? verifySessionToken(parseCookieHeader(params.req.headers.get("cookie"), SESSION_COOKIE_NAME)) : null;
  if (previous?.sid) await revokeSession(previous.sid, previous.userId).catch(() => false);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SEC * 1000);
  const [row] = await db
    .insert(schema.userSessions)
    .values({
      userId: params.user.id,
      mfaVerified: params.mfaVerified,
      authMethod: params.authMethod,
      ipAddress: params.req ? clientIpFromRequest(params.req).slice(0, 64) : null,
      userAgent: params.req?.headers.get("user-agent")?.slice(0, 300) ?? null,
      expiresAt,
    })
    .returning();
  await db
    .update(schema.workspaceUsers)
    .set({ lastLoginAt: new Date() })
    .where(eq(schema.workspaceUsers.id, params.user.id));
  const token = signSessionToken({
    sid: row!.id,
    userId: params.user.id,
    email: params.user.email,
    name: params.user.name,
    role: params.user.role,
    mfaVerified: params.mfaVerified,
    sessionVersion: params.user.sessionVersion,
  });
  return { token, sessionId: row!.id };
}

/**
 * Full session validation: signature, absolute expiry, server-side session row (not revoked, not idle),
 * session version (bumped on password reset / sign-out-everywhere) and account not deleted.
 * Returns fresh name/email from the database rather than whatever the token carried.
 */
export async function validateSessionToken(token: string | null | undefined): Promise<SessionPayload | null> {
  const parsed = verifySessionToken(token);
  if (!parsed?.sid) return null;
  const db = await getDb();
  const [row] = await db
    .select({ s: schema.userSessions, u: schema.workspaceUsers })
    .from(schema.userSessions)
    .innerJoin(schema.workspaceUsers, eq(schema.workspaceUsers.id, schema.userSessions.userId))
    .where(and(eq(schema.userSessions.id, parsed.sid), isNull(schema.userSessions.revokedAt)))
    .limit(1);
  if (!row) return null;
  const { s, u } = row;
  const now = Date.now();
  if (u.id !== parsed.userId || u.deletedAt || u.sessionVersion !== parsed.sessionVersion) return null;
  if (s.expiresAt.getTime() <= now) return null;
  if (now - s.lastSeenAt.getTime() > SESSION_IDLE_TIMEOUT_SEC * 1000) return null;
  if (u.mfaEnabled && !s.mfaVerified) return null;
  if ((u.authProvider === "demo-seed" || u.authProvider === "google-sandbox") && !isDemoSignInEnabled()) return null;
  if (now - s.lastSeenAt.getTime() > LAST_SEEN_WRITE_INTERVAL_MS) {
    await db.update(schema.userSessions).set({ lastSeenAt: new Date(now) }).where(eq(schema.userSessions.id, s.id));
  }
  return {
    sid: s.id,
    userId: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    mfaVerified: s.mfaVerified,
    sessionVersion: u.sessionVersion,
    exp: parsed.exp,
  };
}

export async function getActiveSessionFromRequest(req: Request): Promise<SessionPayload | null> {
  return validateSessionToken(parseCookieHeader(req.headers.get("cookie"), SESSION_COOKIE_NAME));
}

export async function revokeSession(sessionId: string, userId: string): Promise<boolean> {
  const db = await getDb();
  const rows = await db
    .update(schema.userSessions)
    .set({ revokedAt: new Date() })
    .where(
      and(eq(schema.userSessions.id, sessionId), eq(schema.userSessions.userId, userId), isNull(schema.userSessions.revokedAt)),
    )
    .returning({ id: schema.userSessions.id });
  return rows.length > 0;
}

// ─── MFA pending challenge (password or Google succeeded, TOTP still owed) ───────────────────────

export const MFA_PENDING_COOKIE = "stakethread_mfa_pending";
const MFA_PENDING_TTL_SEC = 5 * 60;

export function signMfaPendingToken(userId: string, authMethod: string, returnTo = "/dashboard"): string {
  const data = Buffer.from(
    JSON.stringify({ uid: userId, m: authMethod, r: returnTo, exp: Math.floor(Date.now() / 1000) + MFA_PENDING_TTL_SEC }),
  ).toString("base64url");
  return `${data}.${sign(data, "mfa-pending")}`;
}

export function verifyMfaPendingToken(token: string | null | undefined): { userId: string; authMethod: string; returnTo: string } | null {
  if (!token || token.length > 2048) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const data = token.slice(0, dot);
  const sigBuf = Buffer.from(token.slice(dot + 1));
  const expBuf = Buffer.from(sign(data, "mfa-pending"));
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const p = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as { uid: string; m: string; r: string; exp: number };
    if (!p.uid || p.exp < Math.floor(Date.now() / 1000)) return null;
    return { userId: p.uid, authMethod: p.m, returnTo: p.r || "/dashboard" };
  } catch {
    return null;
  }
}

export function buildMfaPendingCookie(token: string): string {
  const secure = shouldUseSecureCookies() ? "; Secure" : "";
  return `${MFA_PENDING_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/api/auth; SameSite=Lax; Max-Age=${MFA_PENDING_TTL_SEC}${secure}`;
}

export function clearMfaPendingCookie(): string {
  return `${MFA_PENDING_COOKIE}=; HttpOnly; Path=/api/auth; SameSite=Lax; Max-Age=0`;
}

/** Accepts either a current TOTP code or an unused recovery code (which is then burned). */
export async function verifySecondFactor(user: UserRow, code: string): Promise<"totp" | "recovery" | null> {
  const trimmed = code.trim();
  if (user.mfaSecretEnc && /^\d{6}$/.test(trimmed.replace(/\s/g, ""))) {
    const secret = decryptSecret(user.mfaSecretEnc, AUTH_AAD_SCOPE, user.id);
    if (verifyTotpCode(secret, trimmed.replace(/\s/g, ""))) return "totp";
    return null;
  }
  const normalized = trimmed.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (normalized.length !== 10) return null;
  const codes = user.mfaRecoveryCodes ?? [];
  const idx = codes.findIndex((h) => verifyPassword(normalized, h));
  if (idx < 0) return null;
  const db = await getDb();
  await db
    .update(schema.workspaceUsers)
    .set({ mfaRecoveryCodes: codes.filter((_, i) => i !== idx), updatedAt: new Date() })
    .where(eq(schema.workspaceUsers.id, user.id));
  return "recovery";
}

/** Ten single-use recovery codes; returns plaintext once and the hashes to store. */
export function generateRecoveryCodes(): { plain: string[]; hashes: string[] } {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const plain = Array.from({ length: 10 }, () => {
    const bytes = crypto.randomBytes(10);
    const raw = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
  return { plain, hashes: plain.map((c) => hashPassword(c.replace("-", ""))) };
}

export type AuthenticateResult =
  | { ok: true; user: UserRow }
  | { ok: false; status: 401 | 403 | 429; error: string; retryAfterSec?: number; mfaRequired?: boolean; user?: UserRow };

/**
 * Verifies email + password (and the second factor when one is supplied). On success with MFA enabled but
 * no code supplied, returns { ok: false, mfaRequired: true, user } so the caller can start a pending challenge.
 */
export async function authenticateUser(params: {
  email: string;
  password: string;
  totpCode?: string;
  ip?: string;
}): Promise<AuthenticateResult> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const lockKey = normalizeLockoutKey(normalizedEmail, params.ip ?? "local");
  const lock = await checkLockout(lockKey);
  if (lock.locked) {
    return {
      ok: false,
      status: 429,
      error: `Too many failed attempts. Try again in ${lock.retryAfterSec} seconds.`,
      retryAfterSec: lock.retryAfterSec,
    };
  }
  // The email+IP lockout above can be dodged by rotating IPs. This per-account cap stops a
  // distributed guessing run against one account (OWASP ASVS 2.2.1).
  const acctKey = `${ACCOUNT_FAIL_PREFIX}${normalizedEmail}`;
  const acct = await peekRateLimit(acctKey, ACCOUNT_FAIL_LIMIT, ACCOUNT_FAIL_WINDOW_MS);
  if (!acct.allowed) {
    return {
      ok: false,
      status: 429,
      error: `Too many failed sign-in attempts on this account. Try again in ${acct.retryAfterSec} seconds, or reset your password.`,
      retryAfterSec: acct.retryAfterSec,
    };
  }

  const db = await getDb();
  const [user] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.email, normalizedEmail)).limit(1);

  const demoBlocked = user?.authProvider === "demo-seed" && !isDemoSignInEnabled();
  if (!user || user.deletedAt || demoBlocked) {
    runDummyPasswordWork(params.password);
    const updated = await recordFailedAttempt(lockKey);
    await consumeRateLimit(acctKey, ACCOUNT_FAIL_LIMIT, ACCOUNT_FAIL_WINDOW_MS);
    return {
      ok: false,
      status: updated.locked ? 429 : 401,
      error: "Incorrect email or password.",
      retryAfterSec: updated.retryAfterSec,
    };
  }

  if (!verifyPassword(params.password, user.passwordHash)) {
    const updated = await recordFailedAttempt(lockKey);
    await consumeRateLimit(acctKey, ACCOUNT_FAIL_LIMIT, ACCOUNT_FAIL_WINDOW_MS);
    return {
      ok: false,
      status: updated.locked ? 429 : 401,
      error: updated.locked
        ? `Too many failed attempts. Try again in ${updated.retryAfterSec} seconds.`
        : "Incorrect email or password.",
      retryAfterSec: updated.retryAfterSec,
    };
  }

  if (user.mfaEnabled && user.mfaSecretEnc) {
    if (!params.totpCode?.trim()) {
      return { ok: false, status: 401, mfaRequired: true, error: "Enter the code from your authenticator app.", user };
    }
    const factor = await verifySecondFactor(user, params.totpCode);
    if (!factor) {
      const updated = await recordFailedAttempt(lockKey);
      await consumeRateLimit(acctKey, ACCOUNT_FAIL_LIMIT, ACCOUNT_FAIL_WINDOW_MS);
      return {
        ok: false,
        status: updated.locked ? 429 : 401,
        mfaRequired: true,
        error: "That code didn't work. Check your authenticator app and try again.",
        retryAfterSec: updated.retryAfterSec,
      };
    }
  }

  await clearLockout(lockKey);
  if (passwordNeedsRehash(user.passwordHash)) {
    const passwordHash = hashPassword(params.password);
    await db.update(schema.workspaceUsers).set({ passwordHash }).where(eq(schema.workspaceUsers.id, user.id));
    user.passwordHash = passwordHash;
  }
  if (Math.random() < 0.02) void pruneThrottle().catch(() => undefined);
  return { ok: true, user };
}

export function encryptUserMfaSecret(secret: string, userId: string): string {
  return encryptSecret(secret, AUTH_AAD_SCOPE, userId);
}

export function decryptUserMfaSecret(encrypted: string, userId: string): string {
  return decryptSecret(encrypted, AUTH_AAD_SCOPE, userId);
}

/** Signs the user out everywhere: bumps the session version and revokes every session row. */
export async function revokeAllUserSessions(userId: string, exceptSessionId?: string): Promise<number | null> {
  const db = await getDb();
  const [user] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, userId)).limit(1);
  if (!user) return null;
  const now = new Date();
  const conds = [eq(schema.userSessions.userId, userId), isNull(schema.userSessions.revokedAt)];
  if (exceptSessionId) conds.push(ne(schema.userSessions.id, exceptSessionId));
  await db.update(schema.userSessions).set({ revokedAt: now }).where(and(...conds));
  // Keeping the caller's own session (e.g. after a password change) means we can't bump the version.
  if (exceptSessionId) return user.sessionVersion;
  const nextVersion = user.sessionVersion + 1;
  await db
    .update(schema.workspaceUsers)
    .set({ sessionVersion: nextVersion, updatedAt: now })
    .where(eq(schema.workspaceUsers.id, userId));
  return nextVersion;
}

/** Only allow same-site relative redirects ("/path"), never "//host" or "/\host" or absolute URLs. */
export function safeRedirectPath(input: string | null | undefined, fallback = "/dashboard"): string {
  if (!input || typeof input !== "string") return fallback;
  if (!input.startsWith("/") || input.startsWith("//") || input.startsWith("/\\")) return fallback;
  // 2,048 leaves room for an AI connector's sign-in request (/oauth/authorize?client_id=…&redirect_uri=…&state=…).
  if (/[\r\n\t]/.test(input) || input.length > 2048) return fallback;
  return input;
}

export { passwordPolicyErrors } from "./password-policy";
