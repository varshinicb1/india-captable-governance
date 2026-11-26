import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { decryptSecret, encryptSecret } from "./crypto";
import { checkLockout, clearLockout, normalizeLockoutKey, recordFailedAttempt } from "./lockout";
import { verifyTotpCode } from "./totp";

export const SESSION_COOKIE_NAME = "sutraledger_session";
const SESSION_TTL_SEC = 60 * 60 * 12; // 12 hours
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const AUTH_AAD_SCOPE = "workspace-auth";

const DUMMY_SALT = Buffer.from("0123456789abcdef0123456789abcdef", "hex");
const DUMMY_HASH = crypto.scryptSync("constant-time-dummy-password-for-anti-enumeration", DUMMY_SALT, SCRYPT_KEYLEN, {
  N: SCRYPT_N,
  r: SCRYPT_R,
  p: SCRYPT_P,
});

function getSessionSecret(): Buffer {
  const raw = process.env.SESSION_SECRET?.trim() || "sutraledger-local-dev-session-secret-replace-in-prod";
  return crypto.createHash("sha256").update(raw, "utf8").digest();
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P });
  return `scrypt:${SCRYPT_N}:${SCRYPT_R}:${SCRYPT_P}:${salt.toString("hex")}:${derived.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = Buffer.from(parts[4]!, "hex");
  const expected = Buffer.from(parts[5]!, "hex");
  const actual = crypto.scryptSync(password, salt, expected.length, { N, r, p });
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

/** Performs constant-work scrypt against a dummy hash so unknown emails take the same time as known emails. */
export function runDummyPasswordWork(password: string): void {
  const actual = crypto.scryptSync(password, DUMMY_SALT, SCRYPT_KEYLEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P });
  crypto.timingSafeEqual(actual, DUMMY_HASH);
}

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  role: string;
  mfaVerified: boolean;
  sessionVersion: number;
  exp: number;
}

export function signSessionToken(payload: Omit<SessionPayload, "exp">, ttlSec = SESSION_TTL_SEC): string {
  const full: SessionPayload = { ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec };
  const data = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getSessionSecret()).update(data, "utf8").digest("base64url");
  return `${data}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const data = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = crypto.createHmac("sha256", getSessionSecret()).update(data, "utf8").digest("base64url");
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
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export function buildSessionCookie(token: string, maxAgeSec = SESSION_TTL_SEC): string {
  const secure = process.env.NODE_ENV === "production" && process.env.FORCE_SECURE_COOKIES === "true" ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`;
}

export async function getActiveSessionFromRequest(req: Request): Promise<SessionPayload | null> {
  const token = parseCookieHeader(req.headers.get("cookie"), SESSION_COOKIE_NAME);
  const parsed = verifySessionToken(token);
  if (!parsed) return null;
  const db = await getDb();
  const [user] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, parsed.userId)).limit(1);
  if (!user || user.sessionVersion !== parsed.sessionVersion) return null;
  return parsed;
}

export async function authenticateUser(params: { email: string; password: string; totpCode?: string; ip?: string }) {
  const normalizedEmail = params.email.trim().toLowerCase();
  const lockKey = normalizeLockoutKey(normalizedEmail, params.ip ?? "local");
  const lock = checkLockout(lockKey);
  if (lock.locked) {
    return {
      ok: false as const,
      status: 429 as const,
      error: `Account temporarily locked due to repeated failed attempts. Retry in ${lock.retryAfterSec}s.`,
      retryAfterSec: lock.retryAfterSec,
    };
  }

  const db = await getDb();
  const [user] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.email, normalizedEmail)).limit(1);

  if (!user) {
    // Defeat timing-based email enumeration
    runDummyPasswordWork(params.password);
    const updated = recordFailedAttempt(lockKey);
    return {
      ok: false as const,
      status: updated.locked ? (429 as const) : (401 as const),
      error: "Invalid email or password.",
      retryAfterSec: updated.retryAfterSec,
    };
  }

  const passwordValid = verifyPassword(params.password, user.passwordHash);
  if (!passwordValid) {
    const updated = recordFailedAttempt(lockKey);
    return {
      ok: false as const,
      status: updated.locked ? (429 as const) : (401 as const),
      error: updated.locked
        ? `Too many failed attempts. Locked for ${updated.retryAfterSec}s.`
        : "Invalid email or password.",
      retryAfterSec: updated.retryAfterSec,
    };
  }

  let mfaVerified = !user.mfaEnabled;
  if (user.mfaEnabled && user.mfaSecretEnc) {
    if (!params.totpCode?.trim()) {
      return {
        ok: false as const,
        status: 401 as const,
        mfaRequired: true,
        error: "MFA code required for this account.",
      };
    }
    const secret = decryptSecret(user.mfaSecretEnc, AUTH_AAD_SCOPE, user.id);
    if (!verifyTotpCode(secret, params.totpCode)) {
      const updated = recordFailedAttempt(lockKey);
      return {
        ok: false as const,
        status: updated.locked ? (429 as const) : (401 as const),
        mfaRequired: true,
        error: "Invalid 6-digit TOTP authenticator code.",
        retryAfterSec: updated.retryAfterSec,
      };
    }
    mfaVerified = true;
  }

  clearLockout(lockKey);
  const token = signSessionToken({
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    mfaVerified,
    sessionVersion: user.sessionVersion,
  });

  return {
    ok: true as const,
    token,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      mfaEnabled: user.mfaEnabled,
      sessionVersion: user.sessionVersion,
    },
  };
}

export function encryptUserMfaSecret(secret: string, userId: string): string {
  return encryptSecret(secret, AUTH_AAD_SCOPE, userId);
}

export function decryptUserMfaSecret(encrypted: string, userId: string): string {
  return decryptSecret(encrypted, AUTH_AAD_SCOPE, userId);
}

export async function revokeAllUserSessions(userId: string): Promise<number | null> {
  const db = await getDb();
  const [user] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, userId)).limit(1);
  if (!user) return null;
  const nextVersion = user.sessionVersion + 1;
  await db
    .update(schema.workspaceUsers)
    .set({ sessionVersion: nextVersion, updatedAt: new Date() })
    .where(eq(schema.workspaceUsers.id, userId));
  return nextVersion;
}
