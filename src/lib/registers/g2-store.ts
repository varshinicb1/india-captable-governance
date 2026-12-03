import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { G2_KINDS, KIND_SCHEMAS, type G2Kind, type G2Record } from "./g2-schema";

/**
 * Storage for secretarial records (directors, charges, MBP-2, MBP-4, sweat equity, buybacks, auditors, DPT-3,
 * MSME-1, Form DI, compliance profile) and for due-date extensions. Tables are created lazily with the g2_
 * prefix, like capital_entries. Every query is scoped by startup_id (or firm_id for extensions), so an id from
 * another tenant matches nothing.
 */

let ready: Promise<void> | null = null;

export function ensureG2Tables(): Promise<void> {
  ready ??= (async () => {
    const db = await getDb();
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "g2_records" (
        "id" text PRIMARY KEY,
        "startup_id" uuid NOT NULL,
        "kind" text NOT NULL,
        "data" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "created_by" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "g2_records_startup_idx" ON "g2_records" ("startup_id", "kind")`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "g2_due_date_overrides" (
        "id" text PRIMARY KEY,
        "scope" text NOT NULL,
        "firm_id" uuid,
        "calendar_key" text NOT NULL,
        "due_date" text NOT NULL,
        "reference" text NOT NULL DEFAULT '',
        "created_by" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "g2_overrides_key_idx" ON "g2_due_date_overrides" ("calendar_key")`);
  })().catch((err) => {
    ready = null;
    throw err;
  });
  return ready;
}

function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  const r = (res as { rows?: unknown[] })?.rows;
  return Array.isArray(r) ? (r as Array<Record<string, unknown>>) : [];
}

const parseData = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v) as Record<string, unknown>;

function toRecord(r: Record<string, unknown>): G2Record | null {
  const kind = String(r.kind) as G2Kind;
  if (!G2_KINDS.includes(kind)) return null;
  return {
    id: String(r.id),
    kind,
    data: parseData(r.data) as G2Record["data"],
    createdAt: r.created_at ? new Date(String(r.created_at)).toISOString() : "",
  };
}

export async function listG2Records(startupId: string): Promise<G2Record[]> {
  await ensureG2Tables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(
      sql`SELECT * FROM "g2_records" WHERE "startup_id" = ${startupId} AND "deleted_at" IS NULL ORDER BY "created_at" ASC`,
    ),
  );
  return rows.map(toRecord).filter((r): r is G2Record => r !== null);
}

export type G2Input = { kind: G2Kind; data: unknown; id?: string };

/** Validates and stores a record. Profile is one per company (upserted). Returns null if `id` is not this company's. */
export async function saveG2Record(startupId: string, input: G2Input, actor: string): Promise<G2Record | { error: string } | null> {
  if (!G2_KINDS.includes(input.kind)) return { error: "Unknown record type" };
  const parsed = KIND_SCHEMAS[input.kind].safeParse(input.data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: issue ? `${issue.path.join(".") || "value"}: ${issue.message}` : "Validation failed" };
  }
  await ensureG2Tables();
  const db = await getDb();
  const clean = { ...(parsed.data as Record<string, unknown>) };
  // Buyback lines are written only when the buyback is recorded on the cap table, never from the form.
  if (input.kind === "buyback") delete clean.lines;
  const data = JSON.stringify(clean);
  let id = input.id;
  if (!id && input.kind === "profile") {
    const existing = rowsOf(
      await db.execute(sql`SELECT "id" FROM "g2_records" WHERE "startup_id" = ${startupId} AND "kind" = 'profile' AND "deleted_at" IS NULL LIMIT 1`),
    )[0];
    if (existing) id = String(existing.id);
  }
  if (id) {
    if (!/^g2_[0-9a-f]{12}$/.test(id)) return null;
    const rows = rowsOf(
      await db.execute(sql`
        UPDATE "g2_records" SET "data" = CASE WHEN "data" ? 'lines' THEN ${data}::jsonb || jsonb_build_object('lines', "data"->'lines') ELSE ${data}::jsonb END, "updated_at" = now()
        WHERE "id" = ${id} AND "startup_id" = ${startupId} AND "kind" = ${input.kind} AND "deleted_at" IS NULL
        RETURNING *`),
    );
    return rows[0] ? toRecord(rows[0]) : null;
  }
  id = `g2_${crypto.randomBytes(6).toString("hex")}`;
  const rows = rowsOf(
    await db.execute(sql`
      INSERT INTO "g2_records" ("id", "startup_id", "kind", "data", "created_by")
      VALUES (${id}, ${startupId}, ${input.kind}, ${data}::jsonb, ${actor}) RETURNING *`),
  );
  return rows[0] ? toRecord(rows[0]) : null;
}

/** Soft delete, scoped to the company. */
export async function archiveG2Record(startupId: string, id: string): Promise<boolean> {
  if (!/^g2_[0-9a-f]{12}$/.test(id)) return false;
  await ensureG2Tables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(
      sql`UPDATE "g2_records" SET "deleted_at" = now() WHERE "id" = ${id} AND "startup_id" = ${startupId} AND "deleted_at" IS NULL RETURNING "id"`,
    ),
  );
  return rows.length > 0;
}

export interface DirectorSummary {
  startupId: string;
  name: string;
  email: string | null;
  din: string | null;
  designation: string;
  independent: boolean;
  active: boolean;
  appointedOn: string;
  ceasedOn: string | null;
  kycLastFiled: string | null;
  dscExpiry: string | null;
}

/**
 * Directors and KMP for a set of cap-table companies (startups.id). Callers must pass only ids the user may
 * read (for example AccessScope.startupIds); this function does no access check of its own.
 */
export async function listDirectorsForCompanies(startupIds: string[]): Promise<DirectorSummary[]> {
  const ids = startupIds.filter((s) => /^[0-9a-f-]{36}$/i.test(s));
  if (ids.length === 0) return [];
  await ensureG2Tables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      SELECT "startup_id", "data" FROM "g2_records"
      WHERE "kind" = 'director' AND "deleted_at" IS NULL
        AND "startup_id" IN (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)})
      ORDER BY "created_at" ASC`),
  );
  return rows.map((r) => {
    const d = parseData(r.data);
    const str = (k: string) => (d[k] ? String(d[k]) : null);
    return {
      startupId: String(r.startup_id),
      name: String(d.name ?? ""),
      email: str("email"),
      din: str("din"),
      designation: String(d.designation ?? "director"),
      independent: d.designation === "independent",
      active: !d.ceasedOn,
      appointedOn: String(d.appointedOn ?? ""),
      ceasedOn: str("ceasedOn"),
      kycLastFiled: str("kycFiledOn"),
      dscExpiry: str("dscExpiry"),
    };
  });
}

// ==================== DUE-DATE EXTENSIONS ====================

export interface DueDateOverride {
  id: string;
  scope: "platform" | "firm";
  firmId: string | null;
  calendarKey: string;
  dueDate: string;
  reference: string;
  createdBy: string;
  createdAt: string;
}

const toOverride = (r: Record<string, unknown>): DueDateOverride => ({
  id: String(r.id),
  scope: String(r.scope) === "platform" ? "platform" : "firm",
  firmId: r.firm_id ? String(r.firm_id) : null,
  calendarKey: String(r.calendar_key),
  dueDate: String(r.due_date),
  reference: String(r.reference ?? ""),
  createdBy: String(r.created_by ?? ""),
  createdAt: r.created_at ? new Date(String(r.created_at)).toISOString() : "",
});

/** Platform-wide extensions plus the given organisation's own. */
export async function listOverrides(firmId: string | null): Promise<DueDateOverride[]> {
  await ensureG2Tables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(
      firmId
        ? sql`SELECT * FROM "g2_due_date_overrides" WHERE "deleted_at" IS NULL AND ("scope" = 'platform' OR ("scope" = 'firm' AND "firm_id" = ${firmId}::uuid)) ORDER BY "calendar_key"`
        : sql`SELECT * FROM "g2_due_date_overrides" WHERE "deleted_at" IS NULL AND "scope" = 'platform' ORDER BY "calendar_key"`,
    ),
  );
  return rows.map(toOverride);
}

export const CALENDAR_KEY = /^[a-z0-9]+(-[a-z0-9]+){1,3}$/;

/**
 * Saves an extension and moves the matching auto-calendar rows: every Indian company for a platform extension,
 * only this organisation's companies for a firm one. Rows already marked filed keep their dates.
 */
export async function saveOverride(
  input: { scope: "platform" | "firm"; firmId: string | null; calendarKey: string; dueDate: string; reference: string },
  actor: string,
): Promise<{ override: DueDateOverride; moved: number }> {
  await ensureG2Tables();
  const db = await getDb();
  const firm = input.scope === "firm" ? input.firmId : null;
  // One active extension per key and scope.
  await db.execute(
    firm
      ? sql`UPDATE "g2_due_date_overrides" SET "deleted_at" = now() WHERE "deleted_at" IS NULL AND "scope" = 'firm' AND "firm_id" = ${firm}::uuid AND "calendar_key" = ${input.calendarKey}`
      : sql`UPDATE "g2_due_date_overrides" SET "deleted_at" = now() WHERE "deleted_at" IS NULL AND "scope" = 'platform' AND "calendar_key" = ${input.calendarKey}`,
  );
  const id = `ddo_${crypto.randomBytes(6).toString("hex")}`;
  const rows = rowsOf(
    await db.execute(sql`
      INSERT INTO "g2_due_date_overrides" ("id", "scope", "firm_id", "calendar_key", "due_date", "reference", "created_by")
      VALUES (${id}, ${input.scope}, ${firm ? sql`${firm}::uuid` : sql`NULL`}, ${input.calendarKey}, ${input.dueDate}, ${input.reference}, ${actor})
      RETURNING *`),
  );
  const moved = await applyOverrideToCalendar(input.calendarKey, input.dueDate, firm);
  return { override: toOverride(rows[0]!), moved };
}

export async function applyOverrideToCalendar(calendarKey: string, dueDate: string, firmId: string | null): Promise<number> {
  const db = await getDb();
  const suffix = `%\\_${calendarKey.replace(/[%_\\]/g, (c) => `\\${c}`)}`;
  try {
    const res = await db.execute(
      firmId
        ? sql`UPDATE "ops_compliance_deadlines" d SET "due_date" = ${dueDate}
              WHERE d."id" LIKE 'auto\\_%' AND d."id" LIKE ${suffix} AND d."status" <> 'filed'
                AND d."company_id" IN (SELECT "id" FROM "company_letterheads" WHERE "firm_id" = ${firmId}::uuid)
              RETURNING d."id"`
        : sql`UPDATE "ops_compliance_deadlines" SET "due_date" = ${dueDate}
              WHERE "id" LIKE 'auto\\_%' AND "id" LIKE ${suffix} AND "status" <> 'filed'
              RETURNING "id"`,
    );
    return rowsOf(res).length;
  } catch {
    // The ops calendar table may not exist yet on a fresh database: nothing to move.
    return 0;
  }
}

/** Removes an extension. A firm can only remove its own; platform ones need the platform scope. */
export async function archiveOverride(id: string, scope: "platform" | "firm", firmId: string | null): Promise<string | null> {
  if (!/^ddo_[0-9a-f]{12}$/.test(id)) return null;
  await ensureG2Tables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(
      scope === "firm"
        ? sql`UPDATE "g2_due_date_overrides" SET "deleted_at" = now() WHERE "id" = ${id} AND "scope" = 'firm' AND "firm_id" = ${firmId}::uuid AND "deleted_at" IS NULL RETURNING "calendar_key"`
        : sql`UPDATE "g2_due_date_overrides" SET "deleted_at" = now() WHERE "id" = ${id} AND "scope" = 'platform' AND "deleted_at" IS NULL RETURNING "calendar_key"`,
    ),
  );
  return rows[0] ? String(rows[0].calendar_key) : null;
}

/** Overrides as a key -> date map, firm extensions winning over platform ones. */
export function overrideMap(overrides: DueDateOverride[]): Map<string, DueDateOverride> {
  const out = new Map<string, DueDateOverride>();
  for (const o of overrides.filter((o) => o.scope === "platform")) out.set(o.calendarKey, o);
  for (const o of overrides.filter((o) => o.scope === "firm")) out.set(o.calendarKey, o);
  return out;
}

// ==================== DIRECTOR DISCLOSURES BY LINK (MBP-1, DIR-8) ====================

export type DisclosureKind = "mbp1" | "dir8" | "both";

let linksReady: Promise<void> | null = null;
function ensureDisclosureTable(): Promise<void> {
  linksReady ??= (async () => {
    await ensureG2Tables();
    const db = await getDb();
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "g2_disclosure_links" (
        "id" text PRIMARY KEY,
        "token_hash" text NOT NULL UNIQUE,
        "startup_id" uuid NOT NULL,
        "director_id" text NOT NULL,
        "kind" text NOT NULL,
        "created_by" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "expires_at" timestamptz NOT NULL,
        "submitted_at" timestamptz,
        "response" jsonb
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "g2_disclosure_startup_idx" ON "g2_disclosure_links" ("startup_id")`);
  })().catch((e) => {
    linksReady = null;
    throw e;
  });
  return linksReady;
}

const hashToken = (t: string) => crypto.createHash("sha256").update(t).digest("hex");
export const DISCLOSURE_DAYS = 14;

/** Creates a one-time link for a director of this company. Returns null if the director isn't this company's. */
export async function createDisclosureLink(startupId: string, directorId: string, kind: DisclosureKind, actor: string): Promise<{ token: string; expiresAt: string } | null> {
  if (!/^g2_[0-9a-f]{12}$/.test(directorId)) return null;
  await ensureDisclosureTable();
  const db = await getDb();
  const owns = rowsOf(
    await db.execute(sql`SELECT 1 FROM "g2_records" WHERE "id" = ${directorId} AND "startup_id" = ${startupId} AND "kind" = 'director' AND "deleted_at" IS NULL`),
  );
  if (owns.length === 0) return null;
  const token = crypto.randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + DISCLOSURE_DAYS * 86_400_000).toISOString();
  await db.execute(sql`
    INSERT INTO "g2_disclosure_links" ("id", "token_hash", "startup_id", "director_id", "kind", "created_by", "expires_at")
    VALUES (${`dsl_${crypto.randomBytes(6).toString("hex")}`}, ${hashToken(token)}, ${startupId}, ${directorId}, ${kind}, ${actor}, ${expiresAt})`);
  return { token, expiresAt };
}

export interface DisclosureView {
  state: "open" | "submitted" | "expired";
  kind: DisclosureKind;
  companyName: string;
  cin: string;
  directorName: string;
  din: string | null;
  expiresAt: string;
}

async function findLink(token: string) {
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return null;
  await ensureDisclosureTable();
  const db = await getDb();
  return (
    rowsOf(
      await db.execute(sql`
        SELECT l.*, r."data" AS director, s."name" AS company_name, s."cin" AS cin
        FROM "g2_disclosure_links" l
        JOIN "g2_records" r ON r."id" = l."director_id" AND r."startup_id" = l."startup_id" AND r."deleted_at" IS NULL
        JOIN "startups" s ON s."id" = l."startup_id"
        WHERE l."token_hash" = ${hashToken(token)} LIMIT 1`),
    )[0] ?? null
  );
}

/** What the director sees: only their own name and the company's name and CIN. */
export async function getDisclosure(token: string): Promise<DisclosureView | null> {
  const l = await findLink(token);
  if (!l) return null;
  const d = parseData(l.director);
  const expiresAt = new Date(String(l.expires_at)).toISOString();
  return {
    state: l.submitted_at ? "submitted" : Date.parse(expiresAt) < Date.now() ? "expired" : "open",
    kind: String(l.kind) as DisclosureKind,
    companyName: String(l.company_name),
    cin: String(l.cin ?? ""),
    directorName: String(d.name ?? ""),
    din: d.din ? String(d.din) : null,
    expiresAt,
  };
}

/** Records the director's answers once and stamps the director record with today's date. */
export async function submitDisclosure(token: string, response: Record<string, unknown>, today: string): Promise<{ startupId: string; directorId: string; kind: DisclosureKind } | null> {
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return null;
  await ensureDisclosureTable();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      UPDATE "g2_disclosure_links" SET "submitted_at" = now(), "response" = ${JSON.stringify(response)}::jsonb
      WHERE "token_hash" = ${hashToken(token)} AND "submitted_at" IS NULL AND "expires_at" > now()
      RETURNING "startup_id", "director_id", "kind"`),
  );
  const l = rows[0];
  if (!l) return null;
  const kind = String(l.kind) as DisclosureKind;
  const patch: Record<string, string> = {};
  if (kind === "mbp1" || kind === "both") patch.mbp1On = today;
  if (kind === "dir8" || kind === "both") patch.dir8On = today;
  await db.execute(sql`
    UPDATE "g2_records" SET "data" = "data" || ${JSON.stringify(patch)}::jsonb, "updated_at" = now()
    WHERE "id" = ${String(l.director_id)} AND "startup_id" = ${String(l.startup_id)}::uuid AND "kind" = 'director'`);
  return { startupId: String(l.startup_id), directorId: String(l.director_id), kind };
}

export interface DisclosureRow {
  id: string;
  directorId: string;
  kind: DisclosureKind;
  createdAt: string;
  expiresAt: string;
  submittedAt: string | null;
  response: Record<string, unknown> | null;
}

export async function listDisclosures(startupId: string): Promise<DisclosureRow[]> {
  await ensureDisclosureTable();
  const db = await getDb();
  const rows = rowsOf(await db.execute(sql`SELECT * FROM "g2_disclosure_links" WHERE "startup_id" = ${startupId} ORDER BY "created_at" DESC LIMIT 200`));
  return rows.map((r) => ({
    id: String(r.id),
    directorId: String(r.director_id),
    kind: String(r.kind) as DisclosureKind,
    createdAt: new Date(String(r.created_at)).toISOString(),
    expiresAt: new Date(String(r.expires_at)).toISOString(),
    submittedAt: r.submitted_at ? new Date(String(r.submitted_at)).toISOString() : null,
    response: r.response ? parseData(r.response) : null,
  }));
}
