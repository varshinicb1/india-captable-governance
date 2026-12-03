import { sql } from "drizzle-orm";
import { getDb } from "@/db";

/**
 * Per-user notifications, channel preferences and web-push subscriptions.
 *
 * Every row is keyed by user_id and every query filters on it, so one user can never read, mark or delete
 * another user's alerts. Tables are created lazily (idempotent DDL), like the ops tables, so no deploy-time
 * migration is needed.
 */

export type NotificationSeverity = "late" | "due" | "info";

export interface NotificationRow {
  id: string;
  kind: string;
  title: string;
  body: string;
  url: string;
  severity: NotificationSeverity;
  createdAt: string;
  readAt: string | null;
}

export interface NotificationPrefs {
  inApp: boolean;
  email: boolean;
  push: boolean;
  /** Days before a due date to send the first reminder. */
  leadDays: number;
}

export const DEFAULT_PREFS: NotificationPrefs = { inApp: true, email: true, push: true, leadDays: 7 };

function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  const r = (res as { rows?: unknown[] })?.rows;
  return Array.isArray(r) ? (r as Array<Record<string, unknown>>) : [];
}

const toIso = (v: unknown): string | null => (v == null ? null : new Date(v as string).toISOString());

let ready: Promise<void> | null = null;
export function ensureNotificationTables(): Promise<void> {
  ready ??= (async () => {
    const db = await getDb();
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "user_notifications" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL REFERENCES "workspace_users"("id") ON DELETE CASCADE,
        "kind" text NOT NULL,
        "dedupe_key" text NOT NULL,
        "title" text NOT NULL,
        "body" text NOT NULL DEFAULT '',
        "url" text NOT NULL DEFAULT '/dashboard',
        "severity" text NOT NULL DEFAULT 'info',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "read_at" timestamptz,
        "emailed_at" timestamptz,
        "pushed_at" timestamptz
      )`);
    await db.execute(
      sql`CREATE UNIQUE INDEX IF NOT EXISTS "user_notifications_dedupe_idx" ON "user_notifications" ("user_id", "dedupe_key")`,
    );
    await db.execute(
      sql`CREATE INDEX IF NOT EXISTS "user_notifications_user_created_idx" ON "user_notifications" ("user_id", "created_at" DESC)`,
    );
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "notification_prefs" (
        "user_id" uuid PRIMARY KEY REFERENCES "workspace_users"("id") ON DELETE CASCADE,
        "in_app" boolean NOT NULL DEFAULT true,
        "email" boolean NOT NULL DEFAULT true,
        "push" boolean NOT NULL DEFAULT true,
        "lead_days" integer NOT NULL DEFAULT 7,
        "last_swept_at" timestamptz,
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "push_subscriptions" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL REFERENCES "workspace_users"("id") ON DELETE CASCADE,
        "endpoint" text NOT NULL UNIQUE,
        "label" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "last_ok_at" timestamptz
      )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "push_subscriptions_user_idx" ON "push_subscriptions" ("user_id")`);
    // Set once email/push delivery has been tried, so the daily catch-up never picks the same alert twice.
    await db.execute(sql`ALTER TABLE "user_notifications" ADD COLUMN IF NOT EXISTS "delivery_tried_at" timestamptz`);
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

function mapRow(r: Record<string, unknown>): NotificationRow {
  return {
    id: String(r.id),
    kind: String(r.kind),
    title: String(r.title),
    body: String(r.body ?? ""),
    url: String(r.url ?? "/dashboard"),
    severity: (["late", "due", "info"].includes(String(r.severity)) ? r.severity : "info") as NotificationSeverity,
    createdAt: toIso(r.created_at)!,
    readAt: toIso(r.read_at),
  };
}

export async function listNotifications(userId: string, limit = 30): Promise<{ items: NotificationRow[]; unread: number }> {
  await ensureNotificationTables();
  const db = await getDb();
  const [items, count] = await Promise.all([
    db.execute(sql`
      SELECT "id", "kind", "title", "body", "url", "severity", "created_at", "read_at" FROM "user_notifications"
      WHERE "user_id" = ${userId}::uuid ORDER BY "created_at" DESC LIMIT ${Math.min(Math.max(limit, 1), 100)}`),
    db.execute(sql`SELECT count(*)::int AS "n" FROM "user_notifications" WHERE "user_id" = ${userId}::uuid AND "read_at" IS NULL`),
  ]);
  return { items: rowsOf(items).map(mapRow), unread: Number(rowsOf(count)[0]?.n ?? 0) };
}

/** Marks some (or all) of the user's notifications read. Ids that aren't the user's are ignored. */
export async function markRead(userId: string, ids: string[] | "all"): Promise<void> {
  await ensureNotificationTables();
  const db = await getDb();
  if (ids === "all") {
    await db.execute(sql`UPDATE "user_notifications" SET "read_at" = now() WHERE "user_id" = ${userId}::uuid AND "read_at" IS NULL`);
    return;
  }
  const clean = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 100);
  if (clean.length === 0) return;
  await db.execute(sql`
    UPDATE "user_notifications" SET "read_at" = now()
    WHERE "user_id" = ${userId}::uuid AND "read_at" IS NULL
      AND "id" IN (${sql.join(clean.map((id) => sql`${id}::uuid`), sql`, `)})`);
}

export interface NewNotification {
  kind: string;
  dedupeKey: string;
  title: string;
  body: string;
  url: string;
  severity: NotificationSeverity;
}

/** Inserts notifications, skipping any the user already has (same dedupe key). Returns only the new ones. */
export async function insertNotifications(userId: string, items: NewNotification[]): Promise<NotificationRow[]> {
  if (items.length === 0) return [];
  await ensureNotificationTables();
  const db = await getDb();
  const values = items.map(
    (n) =>
      sql`(${userId}::uuid, ${n.kind}, ${n.dedupeKey.slice(0, 300)}, ${n.title.slice(0, 200)}, ${n.body.slice(0, 600)}, ${safeUrl(n.url)}, ${n.severity})`,
  );
  const res = await db.execute(sql`
    INSERT INTO "user_notifications" ("user_id", "kind", "dedupe_key", "title", "body", "url", "severity")
    VALUES ${sql.join(values, sql`, `)}
    ON CONFLICT ("user_id", "dedupe_key") DO NOTHING
    RETURNING "id", "kind", "title", "body", "url", "severity", "created_at", "read_at"`);
  return rowsOf(res).map(mapRow);
}

/** In-app links only: never let a notification point off-site. */
export function safeUrl(url: string): string {
  // Browsers read "/\\host" like "//host", so a backslash after the slash is off-site too.
  if (!url.startsWith("/") || url.startsWith("//") || url.startsWith("/\\") || /[\r\n\t]/.test(url)) return "/dashboard";
  return url.slice(0, 300);
}

/**
 * Alerts from the last day and a half that went out on no channel yet (e.g. the 16th+ investor of a
 * company, or mail held back by the daily budget), grouped by user. Deadline reminders are excluded:
 * the sweep handles those. Each user's rows are only ever their own.
 */
export async function pendingDeliveries(limitUsers: number): Promise<Array<{ userId: string; rows: NotificationRow[] }>> {
  await ensureNotificationTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      SELECT n."user_id", n."id", n."kind", n."title", n."body", n."url", n."severity", n."created_at", n."read_at"
      FROM "user_notifications" n
      WHERE n."user_id" IN (
        SELECT DISTINCT "user_id" FROM "user_notifications"
        WHERE "emailed_at" IS NULL AND "pushed_at" IS NULL AND "delivery_tried_at" IS NULL AND "kind" <> 'deadline' AND "kind" <> 'test'
          AND "created_at" > now() - interval '36 hours'
        LIMIT ${Math.min(Math.max(limitUsers, 1), 50)}
      )
      AND n."emailed_at" IS NULL AND n."pushed_at" IS NULL AND n."delivery_tried_at" IS NULL AND n."kind" <> 'deadline' AND n."kind" <> 'test'
      AND n."created_at" > now() - interval '36 hours'
      ORDER BY n."created_at" DESC`),
  );
  const byUser = new Map<string, NotificationRow[]>();
  for (const r of rows) {
    const uid = String(r.user_id);
    const list = byUser.get(uid) ?? [];
    if (list.length < 10) list.push(mapRow(r));
    byUser.set(uid, list);
  }
  return [...byUser.entries()].map(([userId, list]) => ({ userId, rows: list }));
}

/** Records that delivery was attempted (whatever the outcome), so catch-up skips these alerts. */
export async function markDeliveryTried(userId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDb();
  await db.execute(
    sql`UPDATE "user_notifications" SET "delivery_tried_at" = now() WHERE "user_id" = ${userId}::uuid AND "id" IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`,
  );
}

export async function markDelivered(ids: string[], channel: "email" | "push"): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDb();
  const col = channel === "email" ? sql`"emailed_at"` : sql`"pushed_at"`;
  await db.execute(sql`UPDATE "user_notifications" SET ${col} = now() WHERE "id" IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`);
}

export async function getPrefs(userId: string): Promise<NotificationPrefs & { lastSweptAt: string | null }> {
  await ensureNotificationTables();
  const db = await getDb();
  const r = rowsOf(await db.execute(sql`SELECT * FROM "notification_prefs" WHERE "user_id" = ${userId}::uuid LIMIT 1`))[0];
  if (!r) return { ...DEFAULT_PREFS, lastSweptAt: null };
  return {
    inApp: Boolean(r.in_app),
    email: Boolean(r.email),
    push: Boolean(r.push),
    leadDays: Number(r.lead_days ?? 7),
    lastSweptAt: toIso(r.last_swept_at),
  };
}

export async function savePrefs(userId: string, p: NotificationPrefs): Promise<void> {
  await ensureNotificationTables();
  const db = await getDb();
  await db.execute(sql`
    INSERT INTO "notification_prefs" ("user_id", "in_app", "email", "push", "lead_days", "updated_at")
    VALUES (${userId}::uuid, ${p.inApp}, ${p.email}, ${p.push}, ${p.leadDays}, now())
    ON CONFLICT ("user_id") DO UPDATE SET "in_app" = EXCLUDED."in_app", "email" = EXCLUDED."email",
      "push" = EXCLUDED."push", "lead_days" = EXCLUDED."lead_days", "updated_at" = now()`);
}

/**
 * Claims this user's sweep slot: true when the last sweep is older than `minAgeMs` (and records now).
 * One atomic statement, so two tabs loading at once don't both send the same email.
 */
export async function claimSweep(userId: string, minAgeMs: number): Promise<boolean> {
  await ensureNotificationTables();
  const db = await getDb();
  const cutoff = new Date(Date.now() - minAgeMs).toISOString();
  const res = await db.execute(sql`
    INSERT INTO "notification_prefs" ("user_id", "last_swept_at") VALUES (${userId}::uuid, now())
    ON CONFLICT ("user_id") DO UPDATE SET "last_swept_at" = now()
      WHERE "notification_prefs"."last_swept_at" IS NULL OR "notification_prefs"."last_swept_at" < ${cutoff}::timestamptz
    RETURNING "user_id"`);
  return rowsOf(res).length > 0;
}

/** Users whose last sweep is oldest, for the daily cron. */
export async function usersDueForSweep(olderThanMs: number, limit: number): Promise<string[]> {
  await ensureNotificationTables();
  const db = await getDb();
  const cutoff = new Date(Date.now() - olderThanMs).toISOString();
  const res = await db.execute(sql`
    SELECT u."id" FROM "workspace_users" u
    LEFT JOIN "notification_prefs" p ON p."user_id" = u."id"
    WHERE u."deleted_at" IS NULL AND (p."last_swept_at" IS NULL OR p."last_swept_at" < ${cutoff}::timestamptz)
    ORDER BY p."last_swept_at" ASC NULLS FIRST LIMIT ${limit}`);
  return rowsOf(res).map((r) => String(r.id));
}

export interface PushSubscriptionRow {
  id: string;
  endpoint: string;
}

/** Push endpoints must be HTTPS URLs of a real push service; anything else is rejected (no SSRF via push). */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    if (u.protocol !== "https:") return false;
    const h = u.hostname.toLowerCase();
    return (
      h === "fcm.googleapis.com" ||
      h.endsWith(".push.services.mozilla.com") ||
      h.endsWith(".notify.windows.com") ||
      h.endsWith(".push.apple.com")
    );
  } catch {
    return false;
  }
}

export async function addPushSubscription(userId: string, endpoint: string, label: string): Promise<void> {
  await ensureNotificationTables();
  const db = await getDb();
  // An endpoint belongs to one browser; if it was registered by another account on a shared device, it moves.
  await db.execute(sql`
    INSERT INTO "push_subscriptions" ("user_id", "endpoint", "label") VALUES (${userId}::uuid, ${endpoint}, ${label.slice(0, 80)})
    ON CONFLICT ("endpoint") DO UPDATE SET "user_id" = EXCLUDED."user_id", "label" = EXCLUDED."label", "created_at" = now()`);
}

export async function removePushSubscription(userId: string, endpoint: string): Promise<void> {
  await ensureNotificationTables();
  const db = await getDb();
  await db.execute(sql`DELETE FROM "push_subscriptions" WHERE "user_id" = ${userId}::uuid AND "endpoint" = ${endpoint}`);
}

export async function listPushSubscriptions(userId: string): Promise<PushSubscriptionRow[]> {
  await ensureNotificationTables();
  const db = await getDb();
  const res = await db.execute(sql`SELECT "id", "endpoint" FROM "push_subscriptions" WHERE "user_id" = ${userId}::uuid`);
  return rowsOf(res).map((r) => ({ id: String(r.id), endpoint: String(r.endpoint) }));
}

export async function dropPushSubscription(id: string): Promise<void> {
  const db = await getDb();
  await db.execute(sql`DELETE FROM "push_subscriptions" WHERE "id" = ${id}::uuid`);
}

export async function touchPushSubscription(id: string): Promise<void> {
  const db = await getDb();
  await db.execute(sql`UPDATE "push_subscriptions" SET "last_ok_at" = now() WHERE "id" = ${id}::uuid`);
}
