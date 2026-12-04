import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { sendEmail } from "@/lib/email/mailer";
import { logger } from "@/lib/logger";
import { parseCookieHeader, resolveServerSecret, shouldUseSecureCookies } from "@/lib/security/auth";
import { consumeRateLimit } from "@/lib/security/throttle";
import {
  detectContactKind,
  normalizeContact,
  OTP_IP_LIMIT,
  OTP_MAX_ATTEMPTS,
  OTP_SEND_LIMITS,
  OTP_TTL_MS,
  PORTAL_SESSION_IDLE_MS,
  PORTAL_SESSION_TTL_MS,
  type ContactKind,
} from "./rules";
import { ensurePortalTables, findContact, getClientById, logAccess, requestMeta, rowsOf, type PortalAddress, type PortalClient } from "./store";
import { smsProvider } from "./sms";

/**
 * Sign-in for the client portal. There are no accounts: a person proves they control an email address or
 * mobile number the firm listed for this client (a one-time code, or Google with a verified email), and gets
 * a portal session bound to that one client. Anyone else is refused with the same answer whether or not the
 * address exists, so the portal can't be used to find out who a firm's clients are.
 */

export const PORTAL_COOKIE = "stakethread_portal";

const hmac = (purpose: string, data: string) => crypto.createHmac("sha256", resolveServerSecret(purpose)).update(data).digest("hex");
const codeHash = (codeId: string, code: string) => hmac("client-portal-otp", `${codeId}:${code}`);

export type Throttled = { ok: false; status: 429; retryAfterSec: number; error: string };

async function throttle(key: string, limit: number, windowMs: number): Promise<Throttled | null> {
  const r = await consumeRateLimit(key, limit, windowMs);
  if (r.allowed) return null;
  const mins = Math.ceil(r.retryAfterSec / 60);
  return { ok: false, status: 429, retryAfterSec: r.retryAfterSec, error: `Too many tries. Wait ${mins} minute${mins === 1 ? "" : "s"} and try again.` };
}

export function ipOf(req: Request): string {
  return requestMeta(req).ip || "unknown";
}

export interface CodeRequestResult {
  ok: true;
  kind: ContactKind;
  /** Where the code went, masked; the same answer is given for unknown identifiers. */
  sentTo: string;
}

/**
 * Sends a one-time code if `identifier` is listed for this client. Always answers the same way for a
 * well-formed identifier, so callers learn nothing about who is listed.
 */
export async function requestCode(
  address: PortalAddress,
  identifier: string,
  req: Request,
): Promise<CodeRequestResult | Throttled | { ok: false; status: 400 | 503; error: string }> {
  const kind = detectContactKind(identifier);
  const value = kind ? normalizeContact(kind, identifier) : null;
  if (!kind || !value) return { ok: false, status: 400, error: "Enter your email address or 10-digit mobile number." };
  if (kind === "phone" && !smsProvider()) {
    return { ok: false, status: 503, error: "Codes by text message aren't switched on yet. Use your email address or Google." };
  }
  const ip = ipOf(req);
  const blocked =
    (await throttle(`cp:ip:${ip}`, OTP_IP_LIMIT.limit, OTP_IP_LIMIT.windowMs)) ??
    (await throttle(`cp:send:${kind}:${value}:${OTP_SEND_LIMITS[0].windowMs}`, OTP_SEND_LIMITS[0].limit, OTP_SEND_LIMITS[0].windowMs)) ??
    (await throttle(`cp:send:${kind}:${value}:${OTP_SEND_LIMITS[1].windowMs}`, OTP_SEND_LIMITS[1].limit, OTP_SEND_LIMITS[1].windowMs));
  if (blocked) return blocked;

  const sentTo = kind === "email" ? value.replace(/^(.).*(@.*)$/, "$1***$2") : `${value.slice(0, 3)} ••••• •${value.slice(-4)}`;
  const contact = await findContact(address.client.id, kind, value);
  if (!contact) {
    await logAccess({ firmId: address.client.firmId, clientId: address.client.id, actor: "unknown", actorKind: "client", action: "signin.denied", detail: `Code asked for an unlisted ${kind}`, req });
    return { ok: true, kind, sentTo };
  }

  await ensurePortalTables();
  const d = await getDb();
  // Only the newest code works: older unused ones are retired.
  await d.execute(sql`UPDATE "cp_codes" SET "consumed_at" = now() WHERE "contact_id" = ${contact.id}::uuid AND "consumed_at" IS NULL`);
  const codeId = crypto.randomUUID();
  const expires = new Date(Date.now() + OTP_TTL_MS);

  if (kind === "phone") {
    const sms = smsProvider()!;
    const sent = await sms.send(value).catch((err: unknown) => {
      logger.error("Portal SMS code failed", { provider: sms.name, error: err instanceof Error ? err.message : String(err) });
      return null;
    });
    if (!sent) return { ok: false, status: 503, error: "We couldn't send a text message just now. Try your email address instead." };
    // Provider-held codes (Twilio Verify) are checked by the provider; local ones by hash.
    await d.execute(sql`
      INSERT INTO "cp_codes" ("id", "client_id", "contact_id", "code_hash", "provider", "expires_at")
      VALUES (${codeId}::uuid, ${address.client.id}::uuid, ${contact.id}::uuid, ${sent.code ? codeHash(codeId, sent.code) : ""}, ${sms.name}, ${expires})`);
  } else {
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    await d.execute(sql`
      INSERT INTO "cp_codes" ("id", "client_id", "contact_id", "code_hash", "provider", "expires_at")
      VALUES (${codeId}::uuid, ${address.client.id}::uuid, ${contact.id}::uuid, ${codeHash(codeId, code)}, 'email', ${expires})`);
    await sendEmail({
      kind: "portal_code",
      to: value,
      subject: `${code} is your code for ${address.firmName}'s client portal`,
      heading: "Your sign-in code",
      preheader: `Use ${code} to open your documents. It works for 10 minutes.`,
      code,
      text: `Use this code to open ${address.client.name}'s documents from ${address.firmName}. It works for 10 minutes and only once. If you didn't ask for it, ignore this email.`,
    });
  }
  await logAccess({ firmId: address.client.firmId, clientId: address.client.id, actor: sentTo, actorKind: "client", action: "signin.code_sent", detail: kind, req });
  return { ok: true, kind, sentTo };
}

export type VerifyResult = { ok: true; token: string; contactId: string } | Throttled | { ok: false; status: 400 | 401; error: string };

const WRONG = { ok: false as const, status: 401 as const, error: "That code didn't work. Check it, or ask for a new one." };

export async function verifyCode(address: PortalAddress, identifier: string, code: string, req: Request): Promise<VerifyResult> {
  const kind = detectContactKind(identifier);
  const value = kind ? normalizeContact(kind, identifier) : null;
  if (!kind || !value || !/^\d{4,8}$/.test(code.trim())) return { ok: false, status: 400, error: "Enter the code we sent you." };
  const blocked = await throttle(`cp:ip:${ipOf(req)}`, OTP_IP_LIMIT.limit, OTP_IP_LIMIT.windowMs);
  if (blocked) return blocked;
  const contact = await findContact(address.client.id, kind, value);
  const deny = async (detail: string) => {
    await logAccess({ firmId: address.client.firmId, clientId: address.client.id, actor: kind === "email" ? value.replace(/^(.).*(@.*)$/, "$1***$2") : `•${value.slice(-4)}`, actorKind: "client", action: "signin.failed", detail, req });
    return WRONG;
  };
  if (!contact) return deny("Not listed for this client");

  await ensurePortalTables();
  const d = await getDb();
  const [row] = rowsOf(
    await d.execute(sql`
      UPDATE "cp_codes" SET "attempts" = "attempts" + 1
      WHERE "id" = (
        SELECT "id" FROM "cp_codes" WHERE "contact_id" = ${contact.id}::uuid AND "client_id" = ${address.client.id}::uuid
          AND "consumed_at" IS NULL AND "expires_at" > now() ORDER BY "created_at" DESC LIMIT 1
      ) RETURNING *`),
  );
  if (!row) return deny("No live code");
  if (Number(row.attempts) > OTP_MAX_ATTEMPTS) {
    await d.execute(sql`UPDATE "cp_codes" SET "consumed_at" = now() WHERE "id" = ${String(row.id)}::uuid`);
    return deny("Too many wrong codes");
  }
  let good = false;
  const provider = String(row.provider);
  if (provider === "twilio-verify") {
    good = (await smsProvider()?.check?.(value, code.trim()).catch(() => false)) ?? false;
  } else {
    const want = Buffer.from(String(row.code_hash), "utf8");
    const got = Buffer.from(codeHash(String(row.id), code.trim()), "utf8");
    good = want.length === got.length && crypto.timingSafeEqual(want, got);
  }
  if (!good) return deny("Wrong code");
  // Single use: only the request that flips consumed_at wins.
  const claimed = rowsOf(await d.execute(sql`UPDATE "cp_codes" SET "consumed_at" = now() WHERE "id" = ${String(row.id)}::uuid AND "consumed_at" IS NULL RETURNING "id"`));
  if (!claimed[0]) return deny("Code already used");
  const token = await createPortalSession(address.client, contact.id, kind === "email" ? "email_code" : "sms_code", req);
  return { ok: true, token, contactId: contact.id };
}

/** For Google sign-in: the verified Google email must be listed for the client. */
export async function signInWithVerifiedEmail(client: PortalClient, email: string, req: Request): Promise<string | null> {
  const value = normalizeContact("email", email);
  const contact = value ? await findContact(client.id, "email", value) : null;
  if (!contact) {
    await logAccess({ firmId: client.firmId, clientId: client.id, actor: value ? value.replace(/^(.).*(@.*)$/, "$1***$2") : "unknown", actorKind: "client", action: "signin.denied", detail: "Google account not listed", req });
    return null;
  }
  return createPortalSession(client, contact.id, "google", req);
}

export async function createPortalSession(client: PortalClient, contactId: string, method: string, req: Request): Promise<string> {
  await ensurePortalTables();
  const d = await getDb();
  const token = crypto.randomBytes(32).toString("base64url");
  const m = requestMeta(req);
  await d.execute(sql`
    INSERT INTO "cp_sessions" ("id", "token_hash", "client_id", "contact_id", "method", "ip", "user_agent", "expires_at")
    VALUES (${crypto.randomUUID()}::uuid, ${hmac("client-portal-session", token)}, ${client.id}::uuid, ${contactId}::uuid, ${method}, ${m.ip}, ${m.userAgent}, ${new Date(Date.now() + PORTAL_SESSION_TTL_MS)})`);
  await logAccess({ firmId: client.firmId, clientId: client.id, actor: `contact:${contactId.slice(0, 8)}`, actorKind: "client", action: "signin.ok", detail: method, req });
  return token;
}

export interface PortalSession {
  sessionId: string;
  client: PortalClient;
  contactId: string;
  /** For logs: "Client (email ending •1234)" style label. */
  actor: string;
}

/**
 * The live portal session on this request, or null. Checks expiry, idle time, revocation, that the contact
 * is still listed (removing a contact deletes its sessions) and that the client is still active.
 */
export async function getPortalSession(req: Request): Promise<PortalSession | null> {
  const token = parseCookieHeader(req.headers.get("cookie"), PORTAL_COOKIE);
  if (!token || token.length > 200) return null;
  await ensurePortalTables();
  const d = await getDb();
  const [row] = rowsOf(
    await d.execute(sql`
      UPDATE "cp_sessions" SET "last_seen_at" = now()
      WHERE "token_hash" = ${hmac("client-portal-session", token)} AND "revoked_at" IS NULL AND "expires_at" > now()
        AND "last_seen_at" > now() - make_interval(secs => ${Math.round(PORTAL_SESSION_IDLE_MS / 1000)})
      RETURNING "id", "client_id", "contact_id"`),
  );
  if (!row) return null;
  const client = await getClientById(String(row.client_id));
  if (!client || client.status !== "active") return null;
  const [firm] = rowsOf(await d.execute(sql`SELECT "deleted_at" FROM "firms" WHERE "id" = ${client.firmId}::uuid`));
  if (!firm || firm.deleted_at) return null;
  return { sessionId: String(row.id), client, contactId: String(row.contact_id), actor: `Client contact ${String(row.contact_id).slice(0, 8)}` };
}

export async function endPortalSession(req: Request): Promise<void> {
  const token = parseCookieHeader(req.headers.get("cookie"), PORTAL_COOKIE);
  if (!token) return;
  await ensurePortalTables();
  const d = await getDb();
  await d.execute(sql`UPDATE "cp_sessions" SET "revoked_at" = now() WHERE "token_hash" = ${hmac("client-portal-session", token)}`);
}

export function portalCookie(token: string): string {
  const secure = shouldUseSecureCookies() ? "; Secure" : "";
  return `${PORTAL_COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${Math.round(PORTAL_SESSION_TTL_MS / 1000)}${secure}`;
}

export function clearPortalCookie(): string {
  const secure = shouldUseSecureCookies() ? "; Secure" : "";
  return `${PORTAL_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure}`;
}
