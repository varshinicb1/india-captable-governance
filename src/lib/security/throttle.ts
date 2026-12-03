import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";

/**
 * Database-backed throttling for sign-in and account endpoints.
 *
 * Serverless runtimes (Cloudflare Workers, multiple Node instances) don't share memory between requests,
 * so in-memory counters reset whenever a request lands on a fresh isolate. These counters live in Postgres,
 * so a lockout or limit holds everywhere. Keys are hashed so no email address or IP is stored.
 */

const MAX_FREE_ATTEMPTS = 5;
const BASE_LOCKOUT_MS = 30_000; // 30s, 60s, 120s ... capped at 15 minutes
const MAX_LOCKOUT_MS = 15 * 60_000;
const DECAY_WINDOW_MS = 15 * 60_000;

export interface ThrottleResult {
  allowed: boolean;
  retryAfterSec: number;
}

export interface LockoutState {
  locked: boolean;
  attempts: number;
  retryAfterSec: number;
}

function hashKey(key: string): string {
  return crypto.createHash("sha256").update(key).digest("hex");
}

function rows(res: unknown): Array<Record<string, unknown>> {
  const r = (res as { rows?: unknown })?.rows;
  return Array.isArray(r) ? (r as Array<Record<string, unknown>>) : [];
}

const toMs = (v: unknown): number | null => (v == null ? null : new Date(v as string | Date).getTime());

/** Fixed-window limit: counts this request and says whether it's within `limit` per `windowMs`. */
export async function consumeRateLimit(key: string, limit: number, windowMs: number): Promise<ThrottleResult> {
  const db = await getDb();
  const k = hashKey(`rl:${key}`);
  const windowSec = Math.ceil(windowMs / 1000);
  const res = await db.execute(sql`
    INSERT INTO "auth_throttle" ("key", "count", "window_start", "updated_at")
    VALUES (${k}, 1, now(), now())
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "auth_throttle"."window_start" < now() - make_interval(secs => ${windowSec}) THEN 1 ELSE "auth_throttle"."count" + 1 END,
      "window_start" = CASE WHEN "auth_throttle"."window_start" < now() - make_interval(secs => ${windowSec}) THEN now() ELSE "auth_throttle"."window_start" END,
      "updated_at" = now()
    RETURNING "count", "window_start"
  `);
  const row = rows(res)[0];
  const count = Number(row?.count ?? 1);
  if (count <= limit) return { allowed: true, retryAfterSec: 0 };
  const start = toMs(row?.window_start) ?? Date.now();
  return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((start + windowMs - Date.now()) / 1000)) };
}

/** Reads a fixed-window counter without counting this request. */
export async function peekRateLimit(key: string, limit: number, windowMs: number): Promise<ThrottleResult> {
  const db = await getDb();
  const res = await db.execute(sql`SELECT "count", "window_start" FROM "auth_throttle" WHERE "key" = ${hashKey(`rl:${key}`)}`);
  const row = rows(res)[0];
  if (!row) return { allowed: true, retryAfterSec: 0 };
  const start = toMs(row.window_start) ?? 0;
  if (Date.now() - start > windowMs) return { allowed: true, retryAfterSec: 0 };
  if (Number(row.count) < limit) return { allowed: true, retryAfterSec: 0 };
  return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((start + windowMs - Date.now()) / 1000)) };
}

export async function checkLockoutShared(key: string): Promise<LockoutState> {
  const db = await getDb();
  const res = await db.execute(sql`SELECT "count", "updated_at", "locked_until" FROM "auth_throttle" WHERE "key" = ${hashKey(`lk:${key}`)}`);
  const row = rows(res)[0];
  if (!row) return { locked: false, attempts: 0, retryAfterSec: 0 };
  const now = Date.now();
  const lockedUntil = toMs(row.locked_until);
  if (lockedUntil && now < lockedUntil) {
    return { locked: true, attempts: Number(row.count), retryAfterSec: Math.max(1, Math.ceil((lockedUntil - now) / 1000)) };
  }
  const last = toMs(row.updated_at) ?? 0;
  return { locked: false, attempts: now - last > DECAY_WINDOW_MS ? 0 : Number(row.count), retryAfterSec: 0 };
}

/** Records a failed attempt; from the fifth one on, locks the key for an exponentially growing period. */
export async function recordFailureShared(key: string): Promise<LockoutState> {
  const db = await getDb();
  const k = hashKey(`lk:${key}`);
  const decaySec = Math.ceil(DECAY_WINDOW_MS / 1000);
  const res = await db.execute(sql`
    INSERT INTO "auth_throttle" ("key", "count", "window_start", "updated_at")
    VALUES (${k}, 1, now(), now())
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "auth_throttle"."updated_at" < now() - make_interval(secs => ${decaySec}) THEN 1 ELSE "auth_throttle"."count" + 1 END,
      "updated_at" = now()
    RETURNING "count"
  `);
  const attempts = Number(rows(res)[0]?.count ?? 1);
  if (attempts < MAX_FREE_ATTEMPTS) return { locked: false, attempts, retryAfterSec: 0 };
  const duration = Math.min(MAX_LOCKOUT_MS, BASE_LOCKOUT_MS * 2 ** (attempts - MAX_FREE_ATTEMPTS));
  const until = new Date(Date.now() + duration);
  await db.execute(sql`UPDATE "auth_throttle" SET "locked_until" = ${until.toISOString()}::timestamptz WHERE "key" = ${k}`);
  return { locked: true, attempts, retryAfterSec: Math.ceil(duration / 1000) };
}

export async function clearLockoutShared(key: string): Promise<void> {
  const db = await getDb();
  await db.execute(sql`DELETE FROM "auth_throttle" WHERE "key" = ${hashKey(`lk:${key}`)}`);
}

/** Housekeeping: drops counters untouched for a day. Cheap enough to run opportunistically. */
export async function pruneThrottle(): Promise<void> {
  const db = await getDb();
  await db.execute(sql`DELETE FROM "auth_throttle" WHERE "updated_at" < now() - interval '1 day' AND ("locked_until" IS NULL OR "locked_until" < now())`);
}
