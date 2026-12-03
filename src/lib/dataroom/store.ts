import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";

/**
 * Data-room extras that hang off a share link: download control, viewer analytics and Q&A.
 *
 * Every row carries both the link id and the company id. Reads by a recipient filter on the link id
 * (so one investor never sees another investor's questions or activity); reads by the company filter on
 * the company id, which the caller has already checked with requirePermission. Rows cascade away with
 * their link or company. Tables are created lazily.
 */
let ready: Promise<void> | null = null;

export function ensureDataRoomTables(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const db = await getDb();
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "dr_link_settings" (
          "link_id" uuid PRIMARY KEY REFERENCES "share_links"("id") ON DELETE CASCADE,
          "startup_id" uuid NOT NULL REFERENCES "startups"("id") ON DELETE CASCADE,
          "allow_download" boolean NOT NULL DEFAULT true,
          "updated_at" timestamptz NOT NULL DEFAULT now()
        )
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "dr_sessions" (
          "link_id" uuid NOT NULL REFERENCES "share_links"("id") ON DELETE CASCADE,
          "id" text NOT NULL,
          "startup_id" uuid NOT NULL REFERENCES "startups"("id") ON DELETE CASCADE,
          "device" text NOT NULL DEFAULT '',
          "started_at" timestamptz NOT NULL DEFAULT now(),
          "last_seen_at" timestamptz NOT NULL DEFAULT now(),
          "seconds" integer NOT NULL DEFAULT 0,
          PRIMARY KEY ("link_id", "id")
        )
      `);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "dr_sessions_startup_idx" ON "dr_sessions" ("startup_id")`);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "dr_file_events" (
          "id" text PRIMARY KEY,
          "link_id" uuid NOT NULL REFERENCES "share_links"("id") ON DELETE CASCADE,
          "startup_id" uuid NOT NULL REFERENCES "startups"("id") ON DELETE CASCADE,
          "file_id" uuid NOT NULL,
          "file_name" text NOT NULL DEFAULT '',
          "kind" text NOT NULL,
          "at" timestamptz NOT NULL DEFAULT now()
        )
      `);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "dr_file_events_startup_idx" ON "dr_file_events" ("startup_id", "link_id")`);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "dr_questions" (
          "id" text PRIMARY KEY,
          "link_id" uuid NOT NULL REFERENCES "share_links"("id") ON DELETE CASCADE,
          "startup_id" uuid NOT NULL REFERENCES "startups"("id") ON DELETE CASCADE,
          "file_id" uuid,
          "file_name" text,
          "asker" text NOT NULL,
          "question" text NOT NULL,
          "answer" text,
          "answered_by" text,
          "created_at" timestamptz NOT NULL DEFAULT now(),
          "answered_at" timestamptz
        )
      `);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "dr_questions_startup_idx" ON "dr_questions" ("startup_id", "link_id")`);
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  if (res && typeof res === "object" && "rows" in res && Array.isArray((res as { rows: unknown }).rows)) {
    return (res as { rows: Array<Record<string, unknown>> }).rows;
  }
  return [];
}

const iso = (v: unknown): string | null => (v == null ? null : new Date(v as string).toISOString());

/** Heartbeats are counted at most this far apart, so a tab left open overnight does not add hours. */
export const HEARTBEAT_CAP_SECONDS = 60;
/** Per-link ceilings that keep a leaked link from filling the free database. */
export const MAX_SESSIONS_PER_LINK = 500;
export const MAX_FILE_EVENTS_PER_LINK = 2_000;
export const MAX_QUESTIONS_PER_LINK = 100;

// ---------- download control ----------

export async function getAllowDownload(linkId: string): Promise<boolean> {
  await ensureDataRoomTables();
  const db = await getDb();
  const rows = rowsOf(await db.execute(sql`SELECT "allow_download" FROM "dr_link_settings" WHERE "link_id" = ${linkId} LIMIT 1`));
  return rows.length === 0 ? true : Boolean(rows[0]!.allow_download);
}

export async function setAllowDownload(linkId: string, startupId: string, allow: boolean): Promise<void> {
  await ensureDataRoomTables();
  const db = await getDb();
  await db.execute(sql`
    INSERT INTO "dr_link_settings" ("link_id", "startup_id", "allow_download", "updated_at")
    VALUES (${linkId}, ${startupId}, ${allow}, now())
    ON CONFLICT ("link_id") DO UPDATE SET "allow_download" = ${allow}, "updated_at" = now()
    WHERE "dr_link_settings"."startup_id" = ${startupId}
  `);
}

export async function listAllowDownload(startupId: string): Promise<Map<string, boolean>> {
  await ensureDataRoomTables();
  const db = await getDb();
  const rows = rowsOf(await db.execute(sql`SELECT "link_id", "allow_download" FROM "dr_link_settings" WHERE "startup_id" = ${startupId}`));
  return new Map(rows.map((r) => [String(r.link_id), Boolean(r.allow_download)]));
}

// ---------- viewer analytics ----------

export const SESSION_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

/** Short device label from a user agent; we keep no IP address or full user agent. */
export function deviceLabel(ua: string | null): string {
  const s = ua ?? "";
  const os = /iPhone|iPad/.test(s) ? "iOS" : /Android/.test(s) ? "Android" : /Mac OS X/.test(s) ? "Mac" : /Windows/.test(s) ? "Windows" : /Linux/.test(s) ? "Linux" : "Other";
  const br = /Edg\//.test(s) ? "Edge" : /Chrome\//.test(s) ? "Chrome" : /Firefox\//.test(s) ? "Firefox" : /Safari\//.test(s) ? "Safari" : "Browser";
  return `${br} on ${os}`;
}

/** Starts or continues a viewing session. Returns false when the per-link ceiling is reached. */
export async function touchSession(input: { linkId: string; startupId: string; sessionId: string; device: string }): Promise<boolean> {
  await ensureDataRoomTables();
  const db = await getDb();
  const updated = rowsOf(
    await db.execute(sql`
      UPDATE "dr_sessions"
      SET "seconds" = "seconds" + LEAST(${HEARTBEAT_CAP_SECONDS}, GREATEST(0, EXTRACT(EPOCH FROM (now() - "last_seen_at"))::int)),
          "last_seen_at" = now()
      WHERE "link_id" = ${input.linkId} AND "id" = ${input.sessionId}
      RETURNING "id"
    `),
  );
  if (updated.length > 0) return true;
  const count = rowsOf(await db.execute(sql`SELECT count(*)::int AS n FROM "dr_sessions" WHERE "link_id" = ${input.linkId}`));
  if (Number(count[0]?.n ?? 0) >= MAX_SESSIONS_PER_LINK) return false;
  await db.execute(sql`
    INSERT INTO "dr_sessions" ("link_id", "id", "startup_id", "device")
    VALUES (${input.linkId}, ${input.sessionId}, ${input.startupId}, ${input.device.slice(0, 40)})
    ON CONFLICT ("link_id", "id") DO NOTHING
  `);
  return true;
}

export async function recordFileEvent(input: { linkId: string; startupId: string; fileId: string; fileName: string; kind: "view" | "download" }) {
  await ensureDataRoomTables();
  const db = await getDb();
  const count = rowsOf(await db.execute(sql`SELECT count(*)::int AS n FROM "dr_file_events" WHERE "link_id" = ${input.linkId}`));
  if (Number(count[0]?.n ?? 0) >= MAX_FILE_EVENTS_PER_LINK) return;
  await db.execute(sql`
    INSERT INTO "dr_file_events" ("id", "link_id", "startup_id", "file_id", "file_name", "kind")
    VALUES (${crypto.randomUUID()}, ${input.linkId}, ${input.startupId}, ${input.fileId}, ${input.fileName.slice(0, 200)}, ${input.kind})
  `);
}

export interface LinkAnalytics {
  linkId: string;
  visits: number;
  totalSeconds: number;
  firstSeenAt: string | null;
  lastSeenAt: string | null;
  devices: string[];
  views: number;
  downloads: number;
  files: { fileId: string; fileName: string; views: number; downloads: number; lastAt: string }[];
}

/** Activity for every link of one company. */
export async function analyticsForStartup(startupId: string): Promise<Map<string, LinkAnalytics>> {
  await ensureDataRoomTables();
  const db = await getDb();
  const sessions = rowsOf(
    await db.execute(sql`
      SELECT "link_id", count(*)::int AS visits, COALESCE(sum("seconds"), 0)::int AS seconds,
             min("started_at") AS first_seen, max("last_seen_at") AS last_seen,
             array_agg(DISTINCT "device") AS devices
      FROM "dr_sessions" WHERE "startup_id" = ${startupId} GROUP BY "link_id"
    `),
  );
  const files = rowsOf(
    await db.execute(sql`
      SELECT "link_id", "file_id", max("file_name") AS file_name,
             count(*) FILTER (WHERE "kind" = 'view')::int AS views,
             count(*) FILTER (WHERE "kind" = 'download')::int AS downloads,
             max("at") AS last_at
      FROM "dr_file_events" WHERE "startup_id" = ${startupId} GROUP BY "link_id", "file_id"
    `),
  );
  const out = new Map<string, LinkAnalytics>();
  const get = (linkId: string) => {
    let a = out.get(linkId);
    if (!a) {
      a = { linkId, visits: 0, totalSeconds: 0, firstSeenAt: null, lastSeenAt: null, devices: [], views: 0, downloads: 0, files: [] };
      out.set(linkId, a);
    }
    return a;
  };
  for (const r of sessions) {
    const a = get(String(r.link_id));
    a.visits = Number(r.visits);
    a.totalSeconds = Number(r.seconds);
    a.firstSeenAt = iso(r.first_seen);
    a.lastSeenAt = iso(r.last_seen);
    const devs = Array.isArray(r.devices) ? r.devices : typeof r.devices === "string" ? String(r.devices).replace(/[{}"]/g, "").split(",") : [];
    a.devices = devs.map(String).filter(Boolean);
  }
  for (const r of files) {
    const a = get(String(r.link_id));
    const f = { fileId: String(r.file_id), fileName: String(r.file_name ?? ""), views: Number(r.views), downloads: Number(r.downloads), lastAt: iso(r.last_at)! };
    a.views += f.views;
    a.downloads += f.downloads;
    a.files.push(f);
    if (!a.lastSeenAt || f.lastAt > a.lastSeenAt) a.lastSeenAt = f.lastAt;
  }
  for (const a of out.values()) a.files.sort((x, y) => (x.lastAt < y.lastAt ? 1 : -1));
  return out;
}

// ---------- Q&A ----------

export interface DataRoomQuestion {
  id: string;
  linkId: string;
  fileId: string | null;
  fileName: string | null;
  asker: string;
  question: string;
  answer: string | null;
  answeredBy: string | null;
  createdAt: string;
  answeredAt: string | null;
}

function toQuestion(r: Record<string, unknown>): DataRoomQuestion {
  return {
    id: String(r.id),
    linkId: String(r.link_id),
    fileId: r.file_id ? String(r.file_id) : null,
    fileName: r.file_name ? String(r.file_name) : null,
    asker: String(r.asker),
    question: String(r.question),
    answer: r.answer == null ? null : String(r.answer),
    answeredBy: r.answered_by == null ? null : String(r.answered_by),
    createdAt: iso(r.created_at)!,
    answeredAt: iso(r.answered_at),
  };
}

/** Questions asked through one link only. */
export async function listQuestionsForLink(linkId: string): Promise<DataRoomQuestion[]> {
  await ensureDataRoomTables();
  const db = await getDb();
  return rowsOf(await db.execute(sql`SELECT * FROM "dr_questions" WHERE "link_id" = ${linkId} ORDER BY "created_at" DESC LIMIT 200`)).map(toQuestion);
}

export async function listQuestionsForStartup(startupId: string): Promise<DataRoomQuestion[]> {
  await ensureDataRoomTables();
  const db = await getDb();
  return rowsOf(await db.execute(sql`SELECT * FROM "dr_questions" WHERE "startup_id" = ${startupId} ORDER BY "created_at" DESC LIMIT 500`)).map(toQuestion);
}

export async function askQuestion(input: {
  linkId: string;
  startupId: string;
  asker: string;
  question: string;
  fileId?: string | null;
  fileName?: string | null;
}): Promise<DataRoomQuestion | null> {
  await ensureDataRoomTables();
  const db = await getDb();
  const count = rowsOf(await db.execute(sql`SELECT count(*)::int AS n FROM "dr_questions" WHERE "link_id" = ${input.linkId}`));
  if (Number(count[0]?.n ?? 0) >= MAX_QUESTIONS_PER_LINK) return null;
  const rows = rowsOf(
    await db.execute(sql`
      INSERT INTO "dr_questions" ("id", "link_id", "startup_id", "file_id", "file_name", "asker", "question")
      VALUES (${crypto.randomUUID()}, ${input.linkId}, ${input.startupId}, ${input.fileId ?? null}, ${input.fileName ?? null},
              ${input.asker.slice(0, 160)}, ${input.question})
      RETURNING *
    `),
  );
  return rows[0] ? toQuestion(rows[0]) : null;
}

/** Answers a question, only if it belongs to this company. */
export async function answerQuestion(input: { id: string; startupId: string; answer: string; answeredBy: string }): Promise<DataRoomQuestion | null> {
  await ensureDataRoomTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      UPDATE "dr_questions" SET "answer" = ${input.answer}, "answered_by" = ${input.answeredBy.slice(0, 160)}, "answered_at" = now()
      WHERE "id" = ${input.id} AND "startup_id" = ${input.startupId}
      RETURNING *
    `),
  );
  return rows[0] ? toQuestion(rows[0]) : null;
}
