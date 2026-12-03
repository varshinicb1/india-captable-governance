import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { logger } from "@/lib/logger";

/**
 * Keeps sending inside Resend's free plan (100 emails a day, 3,000 a month by default) and makes sure
 * optional mail (reminders, updates) can never use up the room that password resets, invites and signing
 * codes need. Optional mail stops at 70% of the daily limit and 90% of the monthly one.
 *
 * Counters are per UTC day in Postgres, so they hold across Worker isolates.
 */

const envInt = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

export function sendLimits() {
  const daily = envInt("EMAIL_DAILY_LIMIT", 100);
  const monthly = envInt("EMAIL_MONTHLY_LIMIT", 3000);
  return {
    daily,
    monthly,
    optionalDaily: Math.max(1, Math.floor(daily * 0.7)),
    optionalMonthly: Math.max(1, Math.floor(monthly * 0.9)),
  };
}

function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  const r = (res as { rows?: unknown[] })?.rows;
  return Array.isArray(r) ? (r as Array<Record<string, unknown>>) : [];
}

let ready: Promise<void> | null = null;
function ensureTable(): Promise<void> {
  ready ??= (async () => {
    const db = await getDb();
    await db.execute(sql`CREATE TABLE IF NOT EXISTS "email_send_counts" ("day" date PRIMARY KEY, "sent" integer NOT NULL DEFAULT 0)`);
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

/**
 * Claims one send from today's budget. Returns false when the budget for this kind of mail is used up.
 * If the counter itself fails, essential mail still goes (a password reset matters more than the count)
 * and optional mail is held back.
 */
export async function reserveSend(essential: boolean, now = new Date()): Promise<boolean> {
  const lim = sendLimits();
  const day = now.toISOString().slice(0, 10);
  const monthStart = `${day.slice(0, 7)}-01`;
  try {
    await ensureTable();
    const db = await getDb();
    const cap = essential ? lim.daily : lim.optionalDaily;
    const monthCap = essential ? lim.monthly : lim.optionalMonthly;
    // One statement (one subrequest on Workers): checks the month, then claims a slot for today.
    const claimed = rowsOf(
      await db.execute(sql`
        INSERT INTO "email_send_counts" ("day", "sent")
        SELECT ${day}::date, 1
        WHERE (SELECT coalesce(sum("sent"), 0) FROM "email_send_counts" WHERE "day" >= ${monthStart}::date AND "day" <= ${day}::date) < ${monthCap}
        ON CONFLICT ("day") DO UPDATE SET "sent" = "email_send_counts"."sent" + 1
        WHERE "email_send_counts"."sent" < ${cap}
        RETURNING "sent"`),
    );
    return claimed.length > 0;
  } catch (err) {
    logger.warn("Email budget check failed", { error: err instanceof Error ? err.message : String(err) });
    return essential;
  }
}

/** Gives a claimed send back when the provider refused the message, so failures don't eat the budget. */
export async function releaseSend(now = new Date()): Promise<void> {
  try {
    const db = await getDb();
    await db.execute(sql`UPDATE "email_send_counts" SET "sent" = greatest("sent" - 1, 0) WHERE "day" = ${now.toISOString().slice(0, 10)}::date`);
  } catch {
    /* best effort */
  }
}

export async function sentToday(now = new Date()): Promise<number> {
  try {
    await ensureTable();
    const db = await getDb();
    return Number(rowsOf(await db.execute(sql`SELECT "sent" FROM "email_send_counts" WHERE "day" = ${now.toISOString().slice(0, 10)}::date`))[0]?.sent ?? 0);
  } catch {
    return 0;
  }
}

// ── Unsubscribe links ────────────────────────────────────────────────────────

function unsubscribeSecret(): string | null {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  // Development and tests only; production always has SESSION_SECRET.
  return process.env.NODE_ENV === "production" ? null : "dev-only-unsubscribe-secret";
}

/** A link token bound to one user. It can only switch that user's email alerts off, nothing else. */
export function unsubscribeToken(userId: string): string | null {
  const secret = unsubscribeSecret();
  if (!secret) return null;
  return crypto.createHmac("sha256", secret).update(`email-unsubscribe:${userId}`).digest("base64url").slice(0, 32);
}

export function verifyUnsubscribeToken(userId: string, token: string): boolean {
  const expected = unsubscribeToken(userId);
  if (!expected || typeof token !== "string" || token.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(token));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: string) => UUID.test(s);

export function unsubscribeUrl(baseUrl: string, userId: string): string | null {
  const t = unsubscribeToken(userId);
  if (!t || !isUuid(userId)) return null;
  return `${baseUrl.replace(/\/+$/, "")}/api/notifications/unsubscribe?u=${encodeURIComponent(userId)}&t=${encodeURIComponent(t)}`;
}
