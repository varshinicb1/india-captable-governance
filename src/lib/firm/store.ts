import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";

/**
 * CA/CS firm workspace data: who in the firm owns each client, document requests to clients, the UDIN log,
 * the onboarding (engagement) checklist, firm branding and referrals. Tables are created lazily with the
 * firm_ prefix. Every read and write takes the firm id and filters on it; a client company is only ever
 * touched after `startupsInFirm` confirms it belongs to that firm (tenant isolation).
 */

let ready: Promise<void> | null = null;

export function ensureFirmTables(): Promise<void> {
  ready ??= (async () => {
    const db = await getDb();
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "firm_assignments" (
        "startup_id" uuid PRIMARY KEY,
        "firm_id" uuid NOT NULL,
        "lead_user_id" uuid,
        "reviewer_user_id" uuid,
        "updated_by" text NOT NULL DEFAULT '',
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "firm_assignments_firm_idx" ON "firm_assignments" ("firm_id")`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "firm_doc_requests" (
        "id" text PRIMARY KEY,
        "firm_id" uuid NOT NULL,
        "startup_id" uuid NOT NULL,
        "title" text NOT NULL,
        "details" text NOT NULL DEFAULT '',
        "due_date" text NOT NULL,
        "status" text NOT NULL DEFAULT 'open',
        "reminders_sent" integer NOT NULL DEFAULT 0,
        "last_reminded_at" timestamptz,
        "response_note" text,
        "response_file_id" uuid,
        "responded_by" text,
        "responded_at" timestamptz,
        "created_by" text NOT NULL DEFAULT '',
        "created_by_id" uuid,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "closed_at" timestamptz
      )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "firm_doc_requests_firm_idx" ON "firm_doc_requests" ("firm_id", "status")`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "firm_doc_requests_startup_idx" ON "firm_doc_requests" ("startup_id", "status")`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "firm_udin_log" (
        "id" text PRIMARY KEY,
        "firm_id" uuid NOT NULL,
        "startup_id" uuid,
        "udin" text NOT NULL,
        "body" text NOT NULL DEFAULT 'icai',
        "cert_type" text NOT NULL,
        "issued_on" text NOT NULL,
        "member_name" text NOT NULL,
        "membership_no" text NOT NULL DEFAULT '',
        "description" text NOT NULL DEFAULT '',
        "status" text NOT NULL DEFAULT 'active',
        "created_by" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now()
      )`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS "firm_udin_log_udin_uq" ON "firm_udin_log" ("firm_id", "udin")`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "firm_engagement" (
        "startup_id" uuid NOT NULL,
        "item_key" text NOT NULL,
        "firm_id" uuid NOT NULL,
        "done" boolean NOT NULL DEFAULT false,
        "updated_by" text NOT NULL DEFAULT '',
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY ("startup_id", "item_key")
      )`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "firm_branding" (
        "firm_id" uuid PRIMARY KEY,
        "display_name" text NOT NULL DEFAULT '',
        "logo_data_url" text NOT NULL DEFAULT '',
        "brand_color" text NOT NULL DEFAULT '',
        "tagline" text NOT NULL DEFAULT '',
        "support_email" text NOT NULL DEFAULT '',
        "referral_code" text,
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS "firm_branding_ref_uq" ON "firm_branding" ("referral_code")`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "firm_referrals" (
        "id" text PRIMARY KEY,
        "firm_id" uuid NOT NULL,
        "email" text NOT NULL,
        "name" text NOT NULL DEFAULT '',
        "created_by" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now()
      )`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS "firm_referrals_email_uq" ON "firm_referrals" ("firm_id", "email")`);
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

export function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  const r = (res as { rows?: unknown[] })?.rows;
  return Array.isArray(r) ? (r as Array<Record<string, unknown>>) : [];
}

const iso = (v: unknown) => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));
const str = (v: unknown) => (v == null ? "" : String(v));
const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
const uuidList = (ids: string[]) => sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------- Clients and staff ----------

export interface FirmClient {
  id: string;
  slug: string;
  name: string;
  cin: string;
  sector: string;
  city: string;
  state: string;
  stage: string;
}

export async function listFirmClients(firmId: string): Promise<FirmClient[]> {
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(
      sql`SELECT "id", "slug", "name", "cin", "sector", "city", "state", "stage" FROM "startups" WHERE "firm_id" = ${firmId}::uuid ORDER BY "name" ASC`,
    ),
  );
  return rows.map((r) => ({
    id: str(r.id),
    slug: str(r.slug),
    name: str(r.name),
    cin: str(r.cin),
    sector: str(r.sector),
    city: str(r.city),
    state: str(r.state),
    stage: str(r.stage),
  }));
}

/** The subset of `ids` that are client companies of this firm. Anything else is silently dropped. */
export async function startupsInFirm(firmId: string, ids: string[]): Promise<Set<string>> {
  const clean = [...new Set(ids)].filter((i) => UUID_RE.test(i));
  if (clean.length === 0) return new Set();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`SELECT "id" FROM "startups" WHERE "firm_id" = ${firmId}::uuid AND "id" IN (${uuidList(clean)})`),
  );
  return new Set(rows.map((r) => str(r.id)));
}

export interface FirmStaff {
  userId: string;
  name: string;
  role: string;
}

export async function listFirmStaff(firmId: string): Promise<FirmStaff[]> {
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      SELECT u."id", u."name", m."role" FROM "org_memberships" m JOIN "workspace_users" u ON u."id" = m."user_id"
      WHERE m."firm_id" = ${firmId}::uuid AND u."deleted_at" IS NULL ORDER BY u."name" ASC`),
  );
  return rows.map((r) => ({ userId: str(r.id), name: str(r.name), role: str(r.role) }));
}

export interface Assignment {
  startupId: string;
  leadUserId: string | null;
  reviewerUserId: string | null;
}

export async function listAssignments(firmId: string): Promise<Assignment[]> {
  await ensureFirmTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      SELECT a."startup_id", a."lead_user_id", a."reviewer_user_id" FROM "firm_assignments" a
      JOIN "startups" s ON s."id" = a."startup_id" AND s."firm_id" = a."firm_id"
      WHERE a."firm_id" = ${firmId}::uuid`),
  );
  return rows.map((r) => ({
    startupId: str(r.startup_id),
    leadUserId: r.lead_user_id ? str(r.lead_user_id) : null,
    reviewerUserId: r.reviewer_user_id ? str(r.reviewer_user_id) : null,
  }));
}

/**
 * Sets the lead and/or reviewer on several clients. `undefined` leaves a field as it is, `null` clears it.
 * Caller must have checked that every startup belongs to the firm and every user is a member.
 */
export async function setAssignments(
  firmId: string,
  startupIds: string[],
  change: { leadUserId?: string | null; reviewerUserId?: string | null },
  by: string,
): Promise<number> {
  await ensureFirmTables();
  if (startupIds.length === 0) return 0;
  const db = await getDb();
  const lead = change.leadUserId === undefined ? null : change.leadUserId;
  const rev = change.reviewerUserId === undefined ? null : change.reviewerUserId;
  const keepLead = change.leadUserId === undefined;
  const keepRev = change.reviewerUserId === undefined;
  await db.execute(sql`
    INSERT INTO "firm_assignments" ("startup_id", "firm_id", "lead_user_id", "reviewer_user_id", "updated_by", "updated_at")
    SELECT s."id", ${firmId}::uuid, ${lead}::uuid, ${rev}::uuid, ${by}, now() FROM "startups" s
    WHERE s."firm_id" = ${firmId}::uuid AND s."id" IN (${uuidList(startupIds)})
    ON CONFLICT ("startup_id") DO UPDATE SET
      "firm_id" = EXCLUDED."firm_id",
      "lead_user_id" = CASE WHEN ${keepLead}::boolean THEN "firm_assignments"."lead_user_id" ELSE EXCLUDED."lead_user_id" END,
      "reviewer_user_id" = CASE WHEN ${keepRev}::boolean THEN "firm_assignments"."reviewer_user_id" ELSE EXCLUDED."reviewer_user_id" END,
      "updated_by" = EXCLUDED."updated_by", "updated_at" = now()`);
  return startupIds.length;
}

// ---------- Document requests ----------

export type RequestStatus = "open" | "submitted" | "accepted" | "cancelled";

export interface DocRequest {
  id: string;
  startupId: string;
  title: string;
  details: string;
  dueDate: string;
  status: RequestStatus;
  remindersSent: number;
  lastRemindedAt: string | null;
  responseNote: string | null;
  responseFileId: string | null;
  respondedBy: string | null;
  respondedAt: string | null;
  createdBy: string;
  createdAt: string;
  closedAt: string | null;
}

function toRequest(r: Record<string, unknown>): DocRequest {
  return {
    id: str(r.id),
    startupId: str(r.startup_id),
    title: str(r.title),
    details: str(r.details),
    dueDate: str(r.due_date),
    status: str(r.status) as RequestStatus,
    remindersSent: Number(r.reminders_sent ?? 0),
    lastRemindedAt: iso(r.last_reminded_at),
    responseNote: r.response_note == null ? null : str(r.response_note),
    responseFileId: r.response_file_id == null ? null : str(r.response_file_id),
    respondedBy: r.responded_by == null ? null : str(r.responded_by),
    respondedAt: iso(r.responded_at),
    createdBy: str(r.created_by),
    createdAt: iso(r.created_at) ?? "",
    closedAt: iso(r.closed_at),
  };
}

export async function listFirmRequests(firmId: string): Promise<DocRequest[]> {
  await ensureFirmTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      SELECT * FROM "firm_doc_requests" WHERE "firm_id" = ${firmId}::uuid
      ORDER BY CASE "status" WHEN 'submitted' THEN 0 WHEN 'open' THEN 1 ELSE 2 END, "due_date" ASC LIMIT 500`),
  );
  return rows.map(toRequest);
}

/** Requests for one client company. The firm id is taken from the company itself, so it can't be spoofed. */
export async function listCompanyRequests(startupId: string): Promise<DocRequest[]> {
  await ensureFirmTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      SELECT r.* FROM "firm_doc_requests" r JOIN "startups" s ON s."id" = r."startup_id" AND s."firm_id" = r."firm_id"
      WHERE r."startup_id" = ${startupId}::uuid AND r."status" <> 'cancelled'
      ORDER BY CASE r."status" WHEN 'open' THEN 0 WHEN 'submitted' THEN 1 ELSE 2 END, r."due_date" ASC LIMIT 200`),
  );
  return rows.map(toRequest);
}

export async function getRequestForFirm(firmId: string, id: string): Promise<DocRequest | null> {
  await ensureFirmTables();
  const db = await getDb();
  const rows = rowsOf(await db.execute(sql`SELECT * FROM "firm_doc_requests" WHERE "id" = ${id} AND "firm_id" = ${firmId}::uuid LIMIT 1`));
  return rows[0] ? toRequest(rows[0]) : null;
}

export async function getRequestForCompany(startupId: string, id: string): Promise<DocRequest | null> {
  await ensureFirmTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`SELECT * FROM "firm_doc_requests" WHERE "id" = ${id} AND "startup_id" = ${startupId}::uuid LIMIT 1`),
  );
  return rows[0] ? toRequest(rows[0]) : null;
}

export async function createRequests(
  firmId: string,
  startupIds: string[],
  input: { title: string; details: string; dueDate: string },
  by: { actor: string; userId: string | null },
): Promise<DocRequest[]> {
  await ensureFirmTables();
  const db = await getDb();
  const out: DocRequest[] = [];
  for (const startupId of startupIds) {
    const id = newId("req");
    const rows = rowsOf(
      await db.execute(sql`
        INSERT INTO "firm_doc_requests" ("id", "firm_id", "startup_id", "title", "details", "due_date", "created_by", "created_by_id")
        VALUES (${id}, ${firmId}::uuid, ${startupId}::uuid, ${input.title}, ${input.details}, ${input.dueDate}, ${by.actor}, ${by.userId}::uuid)
        RETURNING *`),
    );
    if (rows[0]) out.push(toRequest(rows[0]));
  }
  return out;
}

/** Firm-side status change. Returns the updated row, or null if it isn't this firm's request. */
export async function updateRequestStatus(
  firmId: string,
  id: string,
  action: "accept" | "reopen" | "cancel" | "reminded",
): Promise<DocRequest | null> {
  await ensureFirmTables();
  const db = await getDb();
  const set =
    action === "accept"
      ? sql`"status" = 'accepted', "closed_at" = now()`
      : action === "cancel"
        ? sql`"status" = 'cancelled', "closed_at" = now()`
        : action === "reopen"
          ? sql`"status" = 'open', "closed_at" = NULL`
          : sql`"reminders_sent" = "reminders_sent" + 1, "last_reminded_at" = now()`;
  const rows = rowsOf(
    await db.execute(sql`UPDATE "firm_doc_requests" SET ${set} WHERE "id" = ${id} AND "firm_id" = ${firmId}::uuid RETURNING *`),
  );
  return rows[0] ? toRequest(rows[0]) : null;
}

/** Client-side answer: a note and/or a file from the company's own vault. */
export async function respondToRequest(
  startupId: string,
  id: string,
  input: { note: string; fileId: string | null },
  by: string,
): Promise<DocRequest | null> {
  await ensureFirmTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      UPDATE "firm_doc_requests" SET "status" = 'submitted', "response_note" = ${input.note || null},
        "response_file_id" = ${input.fileId}::uuid, "responded_by" = ${by}, "responded_at" = now()
      WHERE "id" = ${id} AND "startup_id" = ${startupId}::uuid AND "status" IN ('open', 'submitted') RETURNING *`),
  );
  return rows[0] ? toRequest(rows[0]) : null;
}

/** True when the file is a live file in this company's vault. */
export async function fileBelongsToCompany(fileId: string, startupId: string): Promise<boolean> {
  if (!UUID_RE.test(fileId)) return false;
  const db = await getDb();
  try {
    const rows = rowsOf(
      await db.execute(
        sql`SELECT 1 FROM "stored_files" WHERE "id" = ${fileId}::uuid AND "startup_id" = ${startupId}::uuid AND "deleted_at" IS NULL LIMIT 1`,
      ),
    );
    return rows.length > 0;
  } catch {
    return false;
  }
}

/** Open requests for the companies a client user belongs to (for reminders). */
export async function listOpenRequestsForCompanies(startupIds: string[]): Promise<Array<DocRequest & { companyName: string; slug: string }>> {
  if (startupIds.length === 0) return [];
  await ensureFirmTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      SELECT r.*, s."name" AS "company_name", s."slug" AS "company_slug" FROM "firm_doc_requests" r
      JOIN "startups" s ON s."id" = r."startup_id" AND s."firm_id" = r."firm_id"
      WHERE r."startup_id" IN (${uuidList(startupIds)}) AND r."status" = 'open' ORDER BY r."due_date" ASC LIMIT 100`),
  );
  return rows.map((r) => ({ ...toRequest(r), companyName: str(r.company_name), slug: str(r.company_slug) }));
}

// ---------- UDIN log ----------

export interface UdinEntry {
  id: string;
  startupId: string | null;
  udin: string;
  body: string;
  certType: string;
  issuedOn: string;
  memberName: string;
  membershipNo: string;
  description: string;
  status: "active" | "revoked";
  createdBy: string;
  createdAt: string;
}

const toUdin = (r: Record<string, unknown>): UdinEntry => ({
  id: str(r.id),
  startupId: r.startup_id ? str(r.startup_id) : null,
  udin: str(r.udin),
  body: str(r.body),
  certType: str(r.cert_type),
  issuedOn: str(r.issued_on),
  memberName: str(r.member_name),
  membershipNo: str(r.membership_no),
  description: str(r.description),
  status: str(r.status) === "revoked" ? "revoked" : "active",
  createdBy: str(r.created_by),
  createdAt: iso(r.created_at) ?? "",
});

export async function listUdins(firmId: string): Promise<UdinEntry[]> {
  await ensureFirmTables();
  const db = await getDb();
  return rowsOf(
    await db.execute(sql`SELECT * FROM "firm_udin_log" WHERE "firm_id" = ${firmId}::uuid ORDER BY "issued_on" DESC, "created_at" DESC LIMIT 1000`),
  ).map(toUdin);
}

export async function addUdin(
  firmId: string,
  e: Omit<UdinEntry, "id" | "status" | "createdBy" | "createdAt">,
  by: string,
): Promise<UdinEntry | "duplicate"> {
  await ensureFirmTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      INSERT INTO "firm_udin_log" ("id", "firm_id", "startup_id", "udin", "body", "cert_type", "issued_on", "member_name", "membership_no", "description", "created_by")
      VALUES (${newId("udin")}, ${firmId}::uuid, ${e.startupId}::uuid, ${e.udin}, ${e.body}, ${e.certType}, ${e.issuedOn}, ${e.memberName}, ${e.membershipNo}, ${e.description}, ${by})
      ON CONFLICT ("firm_id", "udin") DO NOTHING RETURNING *`),
  );
  return rows[0] ? toUdin(rows[0]) : "duplicate";
}

export async function setUdinStatus(firmId: string, id: string, status: "active" | "revoked"): Promise<UdinEntry | null> {
  await ensureFirmTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`UPDATE "firm_udin_log" SET "status" = ${status} WHERE "id" = ${id} AND "firm_id" = ${firmId}::uuid RETURNING *`),
  );
  return rows[0] ? toUdin(rows[0]) : null;
}

// ---------- Engagement checklist ----------

export async function listEngagement(firmId: string): Promise<Array<{ startupId: string; itemKey: string; done: boolean }>> {
  await ensureFirmTables();
  const db = await getDb();
  return rowsOf(
    await db.execute(sql`SELECT "startup_id", "item_key", "done" FROM "firm_engagement" WHERE "firm_id" = ${firmId}::uuid`),
  ).map((r) => ({ startupId: str(r.startup_id), itemKey: str(r.item_key), done: Boolean(r.done) }));
}

export async function setEngagementItem(firmId: string, startupId: string, itemKey: string, done: boolean, by: string): Promise<void> {
  await ensureFirmTables();
  const db = await getDb();
  await db.execute(sql`
    INSERT INTO "firm_engagement" ("startup_id", "item_key", "firm_id", "done", "updated_by", "updated_at")
    VALUES (${startupId}::uuid, ${itemKey}, ${firmId}::uuid, ${done}, ${by}, now())
    ON CONFLICT ("startup_id", "item_key") DO UPDATE SET "done" = EXCLUDED."done", "firm_id" = EXCLUDED."firm_id",
      "updated_by" = EXCLUDED."updated_by", "updated_at" = now()`);
}

// ---------- Branding and referrals ----------

export interface FirmBranding {
  displayName: string;
  logoDataUrl: string;
  brandColor: string;
  tagline: string;
  supportEmail: string;
  referralCode: string | null;
}

const EMPTY_BRANDING: FirmBranding = { displayName: "", logoDataUrl: "", brandColor: "", tagline: "", supportEmail: "", referralCode: null };

export async function getBranding(firmId: string): Promise<FirmBranding> {
  await ensureFirmTables();
  const db = await getDb();
  const r = rowsOf(await db.execute(sql`SELECT * FROM "firm_branding" WHERE "firm_id" = ${firmId}::uuid LIMIT 1`))[0];
  if (!r) return { ...EMPTY_BRANDING };
  return {
    displayName: str(r.display_name),
    logoDataUrl: str(r.logo_data_url),
    brandColor: str(r.brand_color),
    tagline: str(r.tagline),
    supportEmail: str(r.support_email),
    referralCode: r.referral_code ? str(r.referral_code) : null,
  };
}

export async function saveBranding(firmId: string, b: Omit<FirmBranding, "referralCode">): Promise<void> {
  await ensureFirmTables();
  const db = await getDb();
  await db.execute(sql`
    INSERT INTO "firm_branding" ("firm_id", "display_name", "logo_data_url", "brand_color", "tagline", "support_email", "updated_at")
    VALUES (${firmId}::uuid, ${b.displayName}, ${b.logoDataUrl}, ${b.brandColor}, ${b.tagline}, ${b.supportEmail}, now())
    ON CONFLICT ("firm_id") DO UPDATE SET "display_name" = EXCLUDED."display_name", "logo_data_url" = EXCLUDED."logo_data_url",
      "brand_color" = EXCLUDED."brand_color", "tagline" = EXCLUDED."tagline", "support_email" = EXCLUDED."support_email", "updated_at" = now()`);
}

/**
 * Branding shown to a client company's own users: the branding of the firm that manages it, only when
 * that firm is a CA/CS practice and has set a display name.
 */
export async function getBrandingForStartup(startupId: string): Promise<(FirmBranding & { firmName: string }) | null> {
  await ensureFirmTables();
  const db = await getDb();
  const r = rowsOf(
    await db.execute(sql`
      SELECT f."name" AS "firm_name", f."kind", b.* FROM "startups" s JOIN "firms" f ON f."id" = s."firm_id"
      LEFT JOIN "firm_branding" b ON b."firm_id" = f."id" WHERE s."id" = ${startupId}::uuid LIMIT 1`),
  )[0];
  if (!r || str(r.kind) !== "practice" || !r.display_name) return null;
  return {
    firmName: str(r.firm_name),
    displayName: str(r.display_name),
    logoDataUrl: str(r.logo_data_url),
    brandColor: str(r.brand_color),
    tagline: str(r.tagline),
    supportEmail: str(r.support_email),
    referralCode: null,
  };
}

/** The firm's referral code, created on first use. 8 characters, no look-alike letters. */
export async function ensureReferralCode(firmId: string): Promise<string> {
  const current = await getBranding(firmId);
  if (current.referralCode) return current.referralCode;
  const db = await getDb();
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 5; attempt++) {
    const bytes = crypto.randomBytes(8);
    const code = [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
    try {
      await db.execute(sql`
        INSERT INTO "firm_branding" ("firm_id", "referral_code") VALUES (${firmId}::uuid, ${code})
        ON CONFLICT ("firm_id") DO UPDATE SET "referral_code" = COALESCE("firm_branding"."referral_code", EXCLUDED."referral_code")`);
      const again = await getBranding(firmId);
      if (again.referralCode) return again.referralCode;
    } catch {
      // Code clash with another firm: try another.
    }
  }
  throw new Error("Could not create a referral code");
}

export interface Referral {
  id: string;
  email: string;
  name: string;
  createdAt: string;
  joined: boolean;
}

export async function listReferrals(firmId: string): Promise<Referral[]> {
  await ensureFirmTables();
  const db = await getDb();
  return rowsOf(
    await db.execute(sql`
      SELECT r.*, EXISTS (SELECT 1 FROM "workspace_users" u WHERE lower(u."email") = lower(r."email") AND u."deleted_at" IS NULL) AS "joined"
      FROM "firm_referrals" r WHERE r."firm_id" = ${firmId}::uuid ORDER BY r."created_at" DESC LIMIT 500`),
  ).map((r) => ({ id: str(r.id), email: str(r.email), name: str(r.name), createdAt: iso(r.created_at) ?? "", joined: Boolean(r.joined) }));
}

export async function addReferral(firmId: string, email: string, name: string, by: string): Promise<boolean> {
  await ensureFirmTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      INSERT INTO "firm_referrals" ("id", "firm_id", "email", "name", "created_by") VALUES (${newId("ref")}, ${firmId}::uuid, ${email.toLowerCase()}, ${name}, ${by})
      ON CONFLICT ("firm_id", "email") DO NOTHING RETURNING "id"`),
  );
  return rows.length > 0;
}
