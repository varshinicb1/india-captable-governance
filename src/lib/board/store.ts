import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureExtendedOpsTables } from "@/lib/ops/extended-store";
import { documentHash } from "@/lib/esign/core";
import { minutesPageCount, type AttendanceMode, type MeetingKind } from "./rules";

/**
 * Board module storage: directors, meeting details (mode, video link, notice, minutes), attendance,
 * action items and committees. Runtime tables with the `board_` prefix; every function takes the
 * company id and filters by it, and the API checks access to that company first.
 */

function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  const r = (res as { rows?: unknown[] })?.rows;
  return Array.isArray(r) ? (r as Array<Record<string, unknown>>) : [];
}
const iso = (v: unknown): string | null => (v == null ? null : new Date(v as string).toISOString());
const str = (v: unknown): string => (v == null ? "" : String(v));

let ready: Promise<void> | null = null;
export function ensureBoardTables(): Promise<void> {
  ready ??= (async () => {
    await ensureExtendedOpsTables();
    const db = await getDb();
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "board_directors" (
        "id" text PRIMARY KEY,
        "company_id" text NOT NULL,
        "name" text NOT NULL,
        "email" text NOT NULL DEFAULT '',
        "din" text NOT NULL DEFAULT '',
        "designation" text NOT NULL DEFAULT 'Director',
        "independent" boolean NOT NULL DEFAULT false,
        "active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "board_directors_company_idx" ON "board_directors" ("company_id")`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "board_meeting_details" (
        "meeting_id" text PRIMARY KEY,
        "company_id" text NOT NULL,
        "kind" text NOT NULL DEFAULT 'board',
        "committee_id" text,
        "serial" text NOT NULL DEFAULT '',
        "start_time" text NOT NULL DEFAULT '',
        "mode" text NOT NULL DEFAULT 'in_person',
        "venue" text NOT NULL DEFAULT '',
        "video_link" text NOT NULL DEFAULT '',
        "recording_location" text NOT NULL DEFAULT '',
        "notice_date" text,
        "notice_by_post" boolean NOT NULL DEFAULT false,
        "shorter_notice_consent" boolean NOT NULL DEFAULT false,
        "chairperson" text NOT NULL DEFAULT '',
        "agenda" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "minutes_text" text NOT NULL DEFAULT '',
        "minutes_status" text NOT NULL DEFAULT 'none',
        "minutes_circulated_at" timestamptz,
        "minutes_final_at" timestamptz,
        "minutes_book" text,
        "minutes_page_from" integer,
        "minutes_page_to" integer,
        "minutes_hash" text,
        "minutes_envelope_id" text,
        "minutes_signed_at" timestamptz,
        "minutes_signed_by" text
      )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "board_meeting_details_company_idx" ON "board_meeting_details" ("company_id")`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "board_attendance" (
        "id" text PRIMARY KEY,
        "meeting_id" text NOT NULL,
        "company_id" text NOT NULL,
        "director_id" text,
        "name" text NOT NULL,
        "capacity" text NOT NULL DEFAULT 'Director',
        "mode" text NOT NULL DEFAULT 'in_person',
        "interested" boolean NOT NULL DEFAULT false,
        "shares" numeric,
        "position" integer NOT NULL DEFAULT 0
      )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "board_attendance_meeting_idx" ON "board_attendance" ("meeting_id")`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "board_action_items" (
        "id" text PRIMARY KEY,
        "company_id" text NOT NULL,
        "meeting_id" text,
        "title" text NOT NULL,
        "owner" text NOT NULL DEFAULT '',
        "due_date" text,
        "status" text NOT NULL DEFAULT 'open',
        "created_by" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "done_at" timestamptz
      )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "board_action_items_company_idx" ON "board_action_items" ("company_id", "status")`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "board_committees" (
        "id" text PRIMARY KEY,
        "company_id" text NOT NULL,
        "name" text NOT NULL,
        "kind" text NOT NULL DEFAULT 'other',
        "chair" text NOT NULL DEFAULT '',
        "members" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "terms" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now()
      )`);
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

// ── Directors ────────────────────────────────────────────────────────────────

export interface BoardDirector {
  id: string;
  name: string;
  email: string;
  din: string;
  designation: string;
  independent: boolean;
  active: boolean;
}

const mapDirector = (r: Record<string, unknown>): BoardDirector => ({
  id: str(r.id),
  name: str(r.name),
  email: str(r.email),
  din: str(r.din),
  designation: str(r.designation),
  independent: Boolean(r.independent),
  active: Boolean(r.active),
});

export async function listBoardDirectors(companyId: string): Promise<BoardDirector[]> {
  await ensureBoardTables();
  const db = await getDb();
  return rowsOf(await db.execute(sql`SELECT * FROM "board_directors" WHERE "company_id" = ${companyId} ORDER BY "active" DESC, "created_at" ASC`)).map(mapDirector);
}

export async function upsertBoardDirector(companyId: string, d: Omit<BoardDirector, "id"> & { id?: string }): Promise<string> {
  await ensureBoardTables();
  const db = await getDb();
  if (d.id) {
    await db.execute(sql`
      UPDATE "board_directors" SET "name" = ${d.name}, "email" = ${d.email}, "din" = ${d.din}, "designation" = ${d.designation},
        "independent" = ${d.independent}, "active" = ${d.active}
      WHERE "id" = ${d.id} AND "company_id" = ${companyId}`);
    return d.id;
  }
  const id = crypto.randomUUID();
  await db.execute(sql`
    INSERT INTO "board_directors" ("id", "company_id", "name", "email", "din", "designation", "independent", "active")
    VALUES (${id}, ${companyId}, ${d.name}, ${d.email}, ${d.din}, ${d.designation}, ${d.independent}, ${d.active})`);
  return id;
}

export async function deleteBoardDirector(companyId: string, id: string): Promise<void> {
  const db = await getDb();
  await db.execute(sql`DELETE FROM "board_directors" WHERE "id" = ${id} AND "company_id" = ${companyId}`);
}

// ── Committees ───────────────────────────────────────────────────────────────

export interface BoardCommittee {
  id: string;
  name: string;
  kind: "audit" | "nrc" | "csr" | "stakeholders" | "other";
  chair: string;
  members: string[];
  terms: string;
}

const mapCommittee = (r: Record<string, unknown>): BoardCommittee => ({
  id: str(r.id),
  name: str(r.name),
  kind: (str(r.kind) as BoardCommittee["kind"]) || "other",
  chair: str(r.chair),
  members: (typeof r.members === "string" ? JSON.parse(r.members) : r.members) as string[],
  terms: str(r.terms),
});

export async function listCommittees(companyId: string): Promise<BoardCommittee[]> {
  await ensureBoardTables();
  const db = await getDb();
  return rowsOf(await db.execute(sql`SELECT * FROM "board_committees" WHERE "company_id" = ${companyId} ORDER BY "created_at" ASC`)).map(mapCommittee);
}

export async function upsertCommittee(companyId: string, c: Omit<BoardCommittee, "id"> & { id?: string }): Promise<string> {
  await ensureBoardTables();
  const db = await getDb();
  if (c.id) {
    await db.execute(sql`
      UPDATE "board_committees" SET "name" = ${c.name}, "kind" = ${c.kind}, "chair" = ${c.chair}, "members" = ${JSON.stringify(c.members)}::jsonb, "terms" = ${c.terms}
      WHERE "id" = ${c.id} AND "company_id" = ${companyId}`);
    return c.id;
  }
  const id = crypto.randomUUID();
  await db.execute(sql`
    INSERT INTO "board_committees" ("id", "company_id", "name", "kind", "chair", "members", "terms")
    VALUES (${id}, ${companyId}, ${c.name}, ${c.kind}, ${c.chair}, ${JSON.stringify(c.members)}::jsonb, ${c.terms})`);
  return id;
}

export async function deleteCommittee(companyId: string, id: string): Promise<void> {
  const db = await getDb();
  await db.execute(sql`DELETE FROM "board_committees" WHERE "id" = ${id} AND "company_id" = ${companyId}`);
}

// ── Action items ─────────────────────────────────────────────────────────────

export interface ActionItem {
  id: string;
  meetingId: string | null;
  meetingTitle: string | null;
  title: string;
  owner: string;
  dueDate: string | null;
  status: "open" | "done";
  createdAt: string;
  doneAt: string | null;
}

export async function listActionItems(companyId: string, meetingId?: string): Promise<ActionItem[]> {
  await ensureBoardTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      SELECT a.*, m."meeting_title" FROM "board_action_items" a
      LEFT JOIN "ops_board_meetings" m ON m."id" = a."meeting_id" AND m."company_id" = a."company_id"
      WHERE a."company_id" = ${companyId} ${meetingId ? sql`AND a."meeting_id" = ${meetingId}` : sql``}
      ORDER BY a."status" ASC, a."due_date" ASC NULLS LAST, a."created_at" DESC`),
  );
  return rows.map((r) => ({
    id: str(r.id),
    meetingId: (r.meeting_id as string | null) ?? null,
    meetingTitle: (r.meeting_title as string | null) ?? null,
    title: str(r.title),
    owner: str(r.owner),
    dueDate: (r.due_date as string | null) ?? null,
    status: str(r.status) === "done" ? "done" : "open",
    createdAt: iso(r.created_at)!,
    doneAt: iso(r.done_at),
  }));
}

export async function createActionItem(companyId: string, a: { meetingId?: string | null; title: string; owner: string; dueDate: string | null; createdBy: string }): Promise<string> {
  await ensureBoardTables();
  const db = await getDb();
  const id = crypto.randomUUID();
  await db.execute(sql`
    INSERT INTO "board_action_items" ("id", "company_id", "meeting_id", "title", "owner", "due_date", "created_by")
    VALUES (${id}, ${companyId}, ${a.meetingId ?? null}, ${a.title}, ${a.owner}, ${a.dueDate}, ${a.createdBy})`);
  return id;
}

export async function updateActionItem(companyId: string, id: string, a: { title?: string; owner?: string; dueDate?: string | null; status?: "open" | "done" }): Promise<void> {
  const db = await getDb();
  await db.execute(sql`
    UPDATE "board_action_items" SET
      "title" = COALESCE(${a.title ?? null}, "title"),
      "owner" = COALESCE(${a.owner ?? null}, "owner"),
      "due_date" = ${a.dueDate === undefined ? sql`"due_date"` : a.dueDate},
      "status" = COALESCE(${a.status ?? null}, "status"),
      "done_at" = CASE WHEN ${a.status ?? null}::text = 'done' THEN now() WHEN ${a.status ?? null}::text = 'open' THEN NULL ELSE "done_at" END
    WHERE "id" = ${id} AND "company_id" = ${companyId}`);
}

export async function deleteActionItem(companyId: string, id: string): Promise<void> {
  const db = await getDb();
  await db.execute(sql`DELETE FROM "board_action_items" WHERE "id" = ${id} AND "company_id" = ${companyId}`);
}

// ── Meetings ─────────────────────────────────────────────────────────────────

export type MinutesStatus = "none" | "draft" | "circulated" | "final" | "signed";

export interface AttendanceRow {
  id: string;
  directorId: string | null;
  name: string;
  capacity: string;
  mode: AttendanceMode;
  interested: boolean;
  shares: number | null;
}

export interface MeetingDetail {
  id: string;
  companyId: string;
  title: string;
  meetingType: string;
  date: string;
  agendaSummary: string;
  status: string;
  kind: MeetingKind;
  committeeId: string | null;
  serial: string;
  startTime: string;
  mode: "in_person" | "video" | "hybrid";
  venue: string;
  videoLink: string;
  recordingLocation: string;
  noticeDate: string | null;
  noticeByPost: boolean;
  shorterNoticeConsent: boolean;
  chairperson: string;
  agenda: string[];
  minutesText: string;
  minutesStatus: MinutesStatus;
  minutesCirculatedAt: string | null;
  minutesFinalAt: string | null;
  minutesBook: string | null;
  minutesPageFrom: number | null;
  minutesPageTo: number | null;
  minutesHash: string | null;
  minutesEnvelopeId: string | null;
  minutesSignedAt: string | null;
  minutesSignedBy: string | null;
  attendance: AttendanceRow[];
}

const TYPE_FOR_KIND: Record<MeetingKind, string> = { board: "Board Meeting", committee: "Board Meeting", agm: "AGM / Stockholder", egm: "AGM / Stockholder" };

function kindFromType(t: string): MeetingKind {
  return t === "AGM / Stockholder" ? "agm" : "board";
}

export async function createMeeting(companyId: string, input: { title: string; kind: MeetingKind; date: string; agenda: string[]; committeeId?: string | null }): Promise<string> {
  await ensureBoardTables();
  const db = await getDb();
  const id = `bm_${crypto.randomUUID().slice(0, 12)}`;
  await db.execute(sql`
    INSERT INTO "ops_board_meetings" ("id", "company_id", "meeting_title", "meeting_type", "meeting_date", "agenda_summary", "quorum_status", "status")
    VALUES (${id}, ${companyId}, ${input.title}, ${TYPE_FOR_KIND[input.kind]}, ${input.date}, ${input.agenda.join("; ")}, ${"To be checked"}, ${"scheduled"})`);
  await db.execute(sql`
    INSERT INTO "board_meeting_details" ("meeting_id", "company_id", "kind", "committee_id", "agenda")
    VALUES (${id}, ${companyId}, ${input.kind}, ${input.committeeId ?? null}, ${JSON.stringify(input.agenda)}::jsonb)`);
  return id;
}

export async function getMeeting(companyId: string, id: string): Promise<MeetingDetail | null> {
  await ensureBoardTables();
  const db = await getDb();
  const r = rowsOf(
    await db.execute(sql`
      SELECT m.*, d.* , m."id" AS mid FROM "ops_board_meetings" m
      LEFT JOIN "board_meeting_details" d ON d."meeting_id" = m."id"
      WHERE m."id" = ${id} AND m."company_id" = ${companyId} LIMIT 1`),
  )[0];
  if (!r) return null;
  const att = rowsOf(
    await db.execute(sql`SELECT * FROM "board_attendance" WHERE "meeting_id" = ${id} AND "company_id" = ${companyId} ORDER BY "position" ASC`),
  ).map((a) => ({
    id: str(a.id),
    directorId: (a.director_id as string | null) ?? null,
    name: str(a.name),
    capacity: str(a.capacity),
    mode: str(a.mode) as AttendanceMode,
    interested: Boolean(a.interested),
    shares: a.shares == null ? null : Number(a.shares),
  }));
  const agenda = r.agenda == null ? [] : ((typeof r.agenda === "string" ? JSON.parse(r.agenda) : r.agenda) as string[]);
  return {
    id: str(r.mid),
    companyId,
    title: str(r.meeting_title),
    meetingType: str(r.meeting_type),
    date: str(r.meeting_date).slice(0, 10),
    agendaSummary: str(r.agenda_summary),
    status: str(r.status),
    kind: (r.kind as MeetingKind) ?? kindFromType(str(r.meeting_type)),
    committeeId: (r.committee_id as string | null) ?? null,
    serial: str(r.serial),
    startTime: str(r.start_time),
    mode: ((r.mode as MeetingDetail["mode"]) ?? "in_person") || "in_person",
    venue: str(r.venue),
    videoLink: str(r.video_link),
    recordingLocation: str(r.recording_location),
    noticeDate: (r.notice_date as string | null) ?? null,
    noticeByPost: Boolean(r.notice_by_post),
    shorterNoticeConsent: Boolean(r.shorter_notice_consent),
    chairperson: str(r.chairperson),
    agenda: agenda.length ? agenda : str(r.agenda_summary).split(/;\s*/).filter(Boolean),
    minutesText: str(r.minutes_text),
    minutesStatus: ((r.minutes_status as MinutesStatus) ?? "none") || "none",
    minutesCirculatedAt: iso(r.minutes_circulated_at),
    minutesFinalAt: iso(r.minutes_final_at),
    minutesBook: (r.minutes_book as string | null) ?? null,
    minutesPageFrom: r.minutes_page_from == null ? null : Number(r.minutes_page_from),
    minutesPageTo: r.minutes_page_to == null ? null : Number(r.minutes_page_to),
    minutesHash: (r.minutes_hash as string | null) ?? null,
    minutesEnvelopeId: (r.minutes_envelope_id as string | null) ?? null,
    minutesSignedAt: iso(r.minutes_signed_at),
    minutesSignedBy: (r.minutes_signed_by as string | null) ?? null,
    attendance: att,
  };
}

/** Older meetings made before the board module have no details row yet. */
async function ensureDetailsRow(companyId: string, id: string): Promise<void> {
  const db = await getDb();
  await db.execute(sql`
    INSERT INTO "board_meeting_details" ("meeting_id", "company_id", "kind")
    SELECT m."id", m."company_id", CASE WHEN m."meeting_type" = 'AGM / Stockholder' THEN 'agm' ELSE 'board' END
    FROM "ops_board_meetings" m WHERE m."id" = ${id} AND m."company_id" = ${companyId}
    ON CONFLICT ("meeting_id") DO NOTHING`);
}

export interface MeetingDetailsPatch {
  title?: string;
  date?: string;
  kind?: MeetingKind;
  committeeId?: string | null;
  serial?: string;
  startTime?: string;
  mode?: MeetingDetail["mode"];
  venue?: string;
  videoLink?: string;
  recordingLocation?: string;
  noticeDate?: string | null;
  noticeByPost?: boolean;
  shorterNoticeConsent?: boolean;
  chairperson?: string;
  agenda?: string[];
  status?: "scheduled" | "held";
}

export async function updateMeetingDetails(companyId: string, id: string, p: MeetingDetailsPatch): Promise<void> {
  await ensureBoardTables();
  await ensureDetailsRow(companyId, id);
  const db = await getDb();
  if (p.title !== undefined || p.date !== undefined || p.agenda !== undefined || p.kind !== undefined || p.status !== undefined) {
    await db.execute(sql`
      UPDATE "ops_board_meetings" SET
        "meeting_title" = COALESCE(${p.title ?? null}, "meeting_title"),
        "meeting_date" = COALESCE(${p.date ?? null}, "meeting_date"),
        "agenda_summary" = COALESCE(${p.agenda ? p.agenda.join("; ") : null}, "agenda_summary"),
        "meeting_type" = COALESCE(${p.kind ? TYPE_FOR_KIND[p.kind] : null}, "meeting_type"),
        "status" = CASE WHEN "status" = 'minutes_signed' THEN "status" ELSE COALESCE(${p.status ?? null}, "status") END
      WHERE "id" = ${id} AND "company_id" = ${companyId}`);
  }
  const set: ReturnType<typeof sql>[] = [];
  const add = (col: string, v: unknown, cast = "") => set.push(sql`${sql.identifier(col)} = ${v}${sql.raw(cast)}`);
  if (p.kind !== undefined) add("kind", p.kind);
  if (p.committeeId !== undefined) add("committee_id", p.committeeId);
  if (p.serial !== undefined) add("serial", p.serial);
  if (p.startTime !== undefined) add("start_time", p.startTime);
  if (p.mode !== undefined) add("mode", p.mode);
  if (p.venue !== undefined) add("venue", p.venue);
  if (p.videoLink !== undefined) add("video_link", p.videoLink);
  if (p.recordingLocation !== undefined) add("recording_location", p.recordingLocation);
  if (p.noticeDate !== undefined) add("notice_date", p.noticeDate);
  if (p.noticeByPost !== undefined) add("notice_by_post", p.noticeByPost);
  if (p.shorterNoticeConsent !== undefined) add("shorter_notice_consent", p.shorterNoticeConsent);
  if (p.chairperson !== undefined) add("chairperson", p.chairperson);
  if (p.agenda !== undefined) add("agenda", JSON.stringify(p.agenda), "::jsonb");
  if (set.length) {
    await db.execute(sql`UPDATE "board_meeting_details" SET ${sql.join(set, sql`, `)} WHERE "meeting_id" = ${id} AND "company_id" = ${companyId}`);
  }
}

export async function saveAttendance(companyId: string, meetingId: string, rows: Array<Omit<AttendanceRow, "id">>): Promise<void> {
  await ensureBoardTables();
  const db = await getDb();
  await db.execute(sql`DELETE FROM "board_attendance" WHERE "meeting_id" = ${meetingId} AND "company_id" = ${companyId}`);
  let pos = 0;
  for (const a of rows) {
    await db.execute(sql`
      INSERT INTO "board_attendance" ("id", "meeting_id", "company_id", "director_id", "name", "capacity", "mode", "interested", "shares", "position")
      VALUES (${crypto.randomUUID()}, ${meetingId}, ${companyId}, ${a.directorId}, ${a.name}, ${a.capacity}, ${a.mode}, ${a.interested}, ${a.shares}, ${pos++})`);
  }
}

export async function setQuorumSummary(companyId: string, meetingId: string, summary: string): Promise<void> {
  const db = await getDb();
  await db.execute(sql`UPDATE "ops_board_meetings" SET "quorum_status" = ${summary.slice(0, 200)} WHERE "id" = ${meetingId} AND "company_id" = ${companyId}`);
}

// ── Minutes ──────────────────────────────────────────────────────────────────

export async function saveMinutesText(companyId: string, meetingId: string, text: string, status: "draft" | "circulated"): Promise<void> {
  await ensureDetailsRow(companyId, meetingId);
  const db = await getDb();
  await db.execute(sql`
    UPDATE "board_meeting_details" SET "minutes_text" = ${text},
      "minutes_status" = ${status},
      "minutes_circulated_at" = CASE WHEN ${status}::text = 'circulated' THEN COALESCE("minutes_circulated_at", now()) ELSE "minutes_circulated_at" END
    WHERE "meeting_id" = ${meetingId} AND "company_id" = ${companyId} AND "minutes_status" IN ('none', 'draft', 'circulated')`);
}

export function minutesBookFor(kind: MeetingKind, committeeId: string | null): string {
  return kind === "agm" || kind === "egm" ? "general" : kind === "committee" ? `committee:${committeeId ?? "general"}` : "board";
}

/**
 * Enters the minutes in the minute book: the text is frozen, hashed and given the next consecutive page
 * numbers in that book (SS-1 para 7.5: pages numbered consecutively, one book per kind of meeting).
 */
export async function finaliseMinutes(companyId: string, meetingId: string): Promise<{ pageFrom: number; pageTo: number; hash: string } | null> {
  const m = await getMeeting(companyId, meetingId);
  if (!m || !m.minutesText.trim() || m.minutesStatus === "final" || m.minutesStatus === "signed") return null;
  const db = await getDb();
  const book = minutesBookFor(m.kind, m.committeeId);
  const hash = documentHash(`Minutes: ${m.title} (${m.date})`, m.minutesText);
  const pages = minutesPageCount(m.minutesText);
  for (let attempt = 0; attempt < 5; attempt++) {
    const last = rowsOf(
      await db.execute(sql`SELECT COALESCE(max("minutes_page_to"), 0) AS p FROM "board_meeting_details" WHERE "company_id" = ${companyId} AND "minutes_book" = ${book}`),
    )[0];
    const from = Number(last?.p ?? 0) + 1;
    const to = from + pages - 1;
    const res = rowsOf(
      await db.execute(sql`
        UPDATE "board_meeting_details" SET "minutes_status" = 'final', "minutes_final_at" = now(), "minutes_book" = ${book},
          "minutes_page_from" = ${from}, "minutes_page_to" = ${to}, "minutes_hash" = ${hash}
        WHERE "meeting_id" = ${meetingId} AND "company_id" = ${companyId} AND "minutes_status" IN ('draft', 'circulated')
          AND NOT EXISTS (SELECT 1 FROM "board_meeting_details" WHERE "company_id" = ${companyId} AND "minutes_book" = ${book} AND "minutes_page_to" >= ${from})
        RETURNING "meeting_id"`),
    );
    if (res.length) {
      await db.execute(sql`UPDATE "ops_board_meetings" SET "status" = CASE WHEN "status" = 'scheduled' THEN 'held' ELSE "status" END WHERE "id" = ${meetingId} AND "company_id" = ${companyId}`);
      return { pageFrom: from, pageTo: to, hash };
    }
  }
  return null;
}

export async function linkMinutesEnvelope(companyId: string, meetingId: string, envelopeId: string): Promise<void> {
  const db = await getDb();
  await db.execute(sql`UPDATE "board_meeting_details" SET "minutes_envelope_id" = ${envelopeId} WHERE "meeting_id" = ${meetingId} AND "company_id" = ${companyId}`);
}

/** Marks minutes signed once the chairperson's e-sign envelope completes. */
export async function markMinutesSigned(companyId: string, meetingId: string, by: string): Promise<void> {
  const db = await getDb();
  await db.execute(sql`
    UPDATE "board_meeting_details" SET "minutes_status" = 'signed', "minutes_signed_at" = now(), "minutes_signed_by" = ${by}
    WHERE "meeting_id" = ${meetingId} AND "company_id" = ${companyId} AND "minutes_status" = 'final'`);
  await db.execute(sql`UPDATE "ops_board_meetings" SET "status" = 'minutes_signed' WHERE "id" = ${meetingId} AND "company_id" = ${companyId}`);
}

export async function listMeetingDates(companyId: string): Promise<Array<{ date: string; kind: MeetingKind }>> {
  await ensureBoardTables();
  const db = await getDb();
  return rowsOf(
    await db.execute(sql`
      SELECT m."meeting_date", COALESCE(d."kind", CASE WHEN m."meeting_type" = 'AGM / Stockholder' THEN 'agm' ELSE 'board' END) AS kind
      FROM "ops_board_meetings" m LEFT JOIN "board_meeting_details" d ON d."meeting_id" = m."id"
      WHERE m."company_id" = ${companyId} AND m."meeting_type" <> 'Written Consent'`),
  ).map((r) => ({ date: str(r.meeting_date).slice(0, 10), kind: r.kind as MeetingKind }));
}
