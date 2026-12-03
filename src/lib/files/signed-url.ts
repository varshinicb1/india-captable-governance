import crypto from "node:crypto";

/**
 * Short-lived signed download links.
 *
 * A link carries the file version, its expiry and who issued it, signed with
 * HMAC-SHA256 under a key derived from SESSION_SECRET. It grants download of exactly
 * that version until it expires, and stops working as soon as the file is deleted.
 */
export const DEFAULT_SIGNED_URL_TTL_SEC = 15 * 60;
export const MAX_SIGNED_URL_TTL_SEC = 24 * 60 * 60;

export interface SignedFileClaim {
  fileId: string;
  versionId: string;
  issuedBy: string;
  exp: number;
}

const g = globalThis as unknown as { __fileUrlEphemeralSecret?: string };

/**
 * SESSION_SECRET, else ENCRYPTION_MASTER_KEY. In production with neither set, a random
 * per-process secret is used: links stop working on restart but can never be forged
 * with a publicly known value.
 */
function signingSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim() || process.env.ENCRYPTION_MASTER_KEY?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV !== "production") return "sutraledger-local-dev-session-secret-replace-in-prod";
  return (g.__fileUrlEphemeralSecret ??= crypto.randomBytes(32).toString("hex"));
}

function signingKey(): Buffer {
  const raw = signingSecret();
  return Buffer.from(crypto.hkdfSync("sha256", Buffer.from(raw, "utf8"), Buffer.alloc(0), Buffer.from("sutraledger:file-url:v1"), 32));
}

export function signFileClaim(claim: Omit<SignedFileClaim, "exp">, ttlSec = DEFAULT_SIGNED_URL_TTL_SEC, nowMs = Date.now()): string {
  const ttl = Math.max(60, Math.min(ttlSec, MAX_SIGNED_URL_TTL_SEC));
  const full: SignedFileClaim = { ...claim, exp: Math.floor(nowMs / 1000) + ttl };
  const data = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", signingKey()).update(data).digest("base64url");
  return `${data}.${sig}`;
}

export function verifyFileClaim(token: string | null | undefined, nowMs = Date.now()): SignedFileClaim | null {
  if (!token || token.length > 2048) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const data = token.slice(0, dot);
  const sig = Buffer.from(token.slice(dot + 1), "utf8");
  const expected = Buffer.from(crypto.createHmac("sha256", signingKey()).update(data).digest("base64url"), "utf8");
  if (sig.length !== expected.length || !crypto.timingSafeEqual(sig, expected)) return null;
  try {
    const claim = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as SignedFileClaim;
    if (!claim.fileId || !claim.versionId || typeof claim.exp !== "number") return null;
    if (claim.exp < Math.floor(nowMs / 1000)) return null;
    return claim;
  } catch {
    return null;
  }
}
