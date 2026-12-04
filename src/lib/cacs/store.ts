import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { rowsOf } from "@/lib/firm/store";
import { assignOpsCompanyToFirm, ensureOpsTenancy } from "@/lib/access/ops-guard";
import { createCompany, type CompanyJurisdiction } from "@/lib/ops/store";
import { isOpen, type TaskMode, type TaskSource, type TaskStatus } from "./rules";

/**
 * Compliance tasks a company routes to its CA/CS, and which CA/CS firms work for which company.
 *
 * Isolation: a task carries both sides. The company side (company_firm_id + ops_company_id) is checked by the
 * ops guard before any company call; the firm side only ever sees rows whose assignee_firm_id is its own id.
 * An invited CA/CS proves the invite with a random token (only its SHA-256 is stored).
 */

let ready: Promise<void> | null = null;

export function ensureCacsTables(): Promise<void> {
  ready ??= (async () => {
    const db = await getDb();
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "cacs_tasks" (
        "id" text PRIMARY KEY,
        "company_firm_id" uuid NOT NULL,
        "ops_company_id" text NOT NULL,
        "company_name" text NOT NULL DEFAULT '',
        "deadline_id" text,
        "source" text NOT NULL DEFAULT 'calendar',
        "title" text NOT NULL,
        "authority" text NOT NULL DEFAULT '',
        "due_date" text,
        "mode" text NOT NULL,
        "status" text NOT NULL,
        "assignee_firm_id" uuid,
        "invite_email" text,
        "invite_name" text NOT NULL DEFAULT '',
        "invite_token_hash" text,
        "invite_expires_at" timestamptz,
        "note" text NOT NULL DEFAULT '',
        "firm_note" text NOT NULL DEFAULT '',
        "created_by" text NOT NULL DEFAULT '',
        "created_by_id" uuid,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "done_at" timestamptz
      )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "cacs_tasks_assignee_idx" ON "cacs_tasks" ("assignee_firm_id", "status")`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "cacs_tasks_company_idx" ON "cacs_tasks" ("ops_company_id", "status")`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS "cacs_tasks_token_uq" ON "cacs_tasks" ("invite_token_hash")`);
    // One live assignment per calendar item.
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS "cacs_tasks_deadline_open_uq" ON "cacs_tasks" ("deadline_id")
      WHERE "deadline_id" IS NOT NULL AND "status" IN ('assigned', 'invited', 'hire_requested', 'in_progress')`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "cacs_links" (
        "ops_company_id" text NOT NULL,
        "firm_id" uuid NOT NULL,
        "company_firm_id" uuid NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY ("ops_company_id", "firm_id")
      )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "cacs_links_firm_idx" ON "cacs_links" ("firm_id")`);
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

const str = (v: unknown) => (v == null ? "" : String(v));
const iso = (v: unknown) => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));
export const hashInviteToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");
export const newInviteToken = () => crypto.randomBytes(24).toString("base64url");

export interface CacsTask {
  id: string;
  companyFirmId: string;
  opsCompanyId: string;
  companyName: string;
  deadlineId: string | null;
  source: TaskSource;
  title: string;
  authority: string;
  dueDate: string | null;
  mode: TaskMode;
  status: TaskStatus;
  assigneeFirmId: string | null;
  assigneeName: string;
  inviteEmail: string | null;
  inviteName: string;
  note: string;
  firmNote: string;
  createdBy: string;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
  doneAt: string | null;
}

function toTask(r: Record<string, unknown>): CacsTask {
  return {
    id: str(r.id),
    companyFirmId: str(r.company_firm_id),
    opsCompanyId: str(r.ops_company_id),
    companyName: str(r.company_name),
    deadlineId: r.deadline_id ? str(r.deadline_id) : null,
    source: str(r.source) === "request" ? "request" : "calendar",
    title: str(r.title),
    authority: str(r.authority),
    dueDate: r.due_date ? str(r.due_date) : null,
    mode: str(r.mode) as TaskMode,
    status: str(r.status) as TaskStatus,
    assigneeFirmId: r.assignee_firm_id ? str(r.assignee_firm_id) : null,
    assigneeName: str(r.assignee_name),
    inviteEmail: r.invite_email ? str(r.invite_email) : null,
    inviteName: str(r.invite_name),
    note: str(r.note),
    firmNote: str(r.firm_note),
    createdBy: str(r.created_by),
    createdById: r.created_by_id ? str(r.created_by_id) : null,
    createdAt: iso(r.created_at) ?? "",
    updatedAt: iso(r.updated_at) ?? "",
    doneAt: iso(r.done_at),
  };
}

const SELECT_TASK = sql`SELECT t.*, f."name" AS "assignee_name" FROM "cacs_tasks" t LEFT JOIN "firms" f ON f."id" = t."assignee_firm_id"`;

// ---------- Company side ----------

export async function listCompanyTasks(opsCompanyId: string): Promise<CacsTask[]> {
  await ensureCacsTables();
  const db = await getDb();
  return rowsOf(
    await db.execute(sql`${SELECT_TASK} WHERE t."ops_company_id" = ${opsCompanyId} ORDER BY t."created_at" DESC LIMIT 300`),
  ).map(toTask);
}

/** CA/CS firms that already work for this company on Stakethread. */
export async function listCompanyFirms(opsCompanyId: string): Promise<Array<{ firmId: string; name: string }>> {
  await ensureCacsTables();
  const db = await getDb();
  return rowsOf(
    await db.execute(sql`
      SELECT l."firm_id", f."name" FROM "cacs_links" l JOIN "firms" f ON f."id" = l."firm_id"
      WHERE l."ops_company_id" = ${opsCompanyId} ORDER BY f."name" ASC`),
  ).map((r) => ({ firmId: str(r.firm_id), name: str(r.name) }));
}

export async function isLinked(opsCompanyId: string, firmId: string): Promise<boolean> {
  await ensureCacsTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`SELECT 1 FROM "cacs_links" WHERE "ops_company_id" = ${opsCompanyId} AND "firm_id" = ${firmId}::uuid LIMIT 1`),
  );
  return rows.length > 0;
}

export async function linkFirm(opsCompanyId: string, firmId: string, companyFirmId: string): Promise<void> {
  await ensureCacsTables();
  const db = await getDb();
  await db.execute(sql`
    INSERT INTO "cacs_links" ("ops_company_id", "firm_id", "company_firm_id") VALUES (${opsCompanyId}, ${firmId}::uuid, ${companyFirmId}::uuid)
    ON CONFLICT DO NOTHING`);
}

/**
 * A practice firm whose owner or admin uses this email, so a task can go straight to its list. Only practice
 * organisations count; a founder's own workspace is never a CA/CS.
 */
export async function findPracticeByEmail(email: string): Promise<{ firmId: string; name: string } | null> {
  const db = await getDb();
  const r = rowsOf(
    await db.execute(sql`
      SELECT f."id", f."name" FROM "workspace_users" u
      JOIN "org_memberships" m ON m."user_id" = u."id" AND m."role" IN ('owner', 'admin')
      JOIN "firms" f ON f."id" = m."firm_id" AND f."kind" = 'practice'
      WHERE lower(u."email") = lower(${email}) AND u."deleted_at" IS NULL
      ORDER BY m."role" = 'owner' DESC, f."name" ASC LIMIT 1`),
  )[0];
  return r ? { firmId: str(r.id), name: str(r.name) } : null;
}

export interface NewTask {
  companyFirmId: string;
  opsCompanyId: string;
  companyName: string;
  deadlineId: string | null;
  source: TaskSource;
  title: string;
  authority: string;
  dueDate: string | null;
  mode: TaskMode;
  status: TaskStatus;
  assigneeFirmId: string | null;
  inviteEmail: string | null;
  inviteName: string;
  inviteTokenHash: string | null;
  note: string;
  createdBy: string;
  createdById: string | null;
}

/** Creates a task. Returns "duplicate" when the calendar item already has a live assignment. */
export async function createTask(t: NewTask): Promise<CacsTask | "duplicate"> {
  await ensureCacsTables();
  const db = await getDb();
  const id = `tsk_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
  const expires = t.inviteTokenHash ? new Date(Date.now() + 30 * 86_400_000).toISOString() : null;
  try {
    await db.execute(sql`
      INSERT INTO "cacs_tasks" ("id", "company_firm_id", "ops_company_id", "company_name", "deadline_id", "source", "title", "authority", "due_date",
        "mode", "status", "assignee_firm_id", "invite_email", "invite_name", "invite_token_hash", "invite_expires_at", "note", "created_by", "created_by_id")
      VALUES (${id}, ${t.companyFirmId}::uuid, ${t.opsCompanyId}, ${t.companyName}, ${t.deadlineId}, ${t.source}, ${t.title}, ${t.authority}, ${t.dueDate},
        ${t.mode}, ${t.status}, ${t.assigneeFirmId}::uuid, ${t.inviteEmail}, ${t.inviteName}, ${t.inviteTokenHash}, ${expires}, ${t.note}, ${t.createdBy}, ${t.createdById}::uuid)`);
  } catch (e) {
    const cause = (e as { cause?: { message?: string; code?: string } })?.cause;
    if (cause?.code === "23505" || /cacs_tasks_deadline_open_uq|duplicate key/i.test(`${e instanceof Error ? e.message : String(e)} ${cause?.message ?? ""}`)) return "duplicate";
    throw e;
  }
  return (await getTask(id))!;
}

export async function getTask(id: string): Promise<CacsTask | null> {
  await ensureCacsTables();
  const db = await getDb();
  const r = rowsOf(await db.execute(sql`${SELECT_TASK} WHERE t."id" = ${id} LIMIT 1`))[0];
  return r ? toTask(r) : null;
}

/** The company withdraws a task. Only for its own company. */
export async function cancelTask(id: string, opsCompanyId: string): Promise<boolean> {
  await ensureCacsTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      UPDATE "cacs_tasks" SET "status" = 'cancelled', "invite_token_hash" = NULL, "updated_at" = now()
      WHERE "id" = ${id} AND "ops_company_id" = ${opsCompanyId} AND "status" IN ('assigned', 'invited', 'hire_requested', 'in_progress', 'declined')
      RETURNING "id"`),
  );
  return rows.length > 0;
}

// ---------- Firm side ----------

export async function listFirmTasks(firmId: string): Promise<CacsTask[]> {
  await ensureCacsTables();
  const db = await getDb();
  return rowsOf(
    await db.execute(sql`${SELECT_TASK} WHERE t."assignee_firm_id" = ${firmId}::uuid ORDER BY t."created_at" DESC LIMIT 500`),
  ).map(toTask);
}

/** Companies that gave this firm work but are not its own clients. */
export async function listLinkedCompanies(firmId: string): Promise<Array<{ opsCompanyId: string; name: string; companyFirmId: string }>> {
  await ensureCacsTables();
  await ensureOpsTenancy();
  const db = await getDb();
  return rowsOf(
    await db.execute(sql`
      SELECT l."ops_company_id", l."company_firm_id", c."company_name" FROM "cacs_links" l
      JOIN "company_letterheads" c ON c."id" = l."ops_company_id"
      WHERE l."firm_id" = ${firmId}::uuid AND (c."firm_id" IS NULL OR c."firm_id" <> ${firmId}::uuid)
      ORDER BY c."company_name" ASC`),
  ).map((r) => ({ opsCompanyId: str(r.ops_company_id), name: str(r.company_name), companyFirmId: str(r.company_firm_id) }));
}

/** Moves a task this firm holds. The caller checked the transition with firmCanMove. */
export async function setFirmTaskStatus(id: string, firmId: string, status: TaskStatus, firmNote: string | null): Promise<CacsTask | null> {
  await ensureCacsTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      UPDATE "cacs_tasks" SET "status" = ${status}, "updated_at" = now(),
        "done_at" = CASE WHEN ${status} = 'done' THEN now() ELSE NULL END,
        "firm_note" = COALESCE(${firmNote}, "firm_note")
      WHERE "id" = ${id} AND "assignee_firm_id" = ${firmId}::uuid RETURNING "id"`),
  );
  return rows[0] ? getTask(id) : null;
}

/** The task an invite token points to, if the invite is still live. */
export async function findInvite(token: string): Promise<CacsTask | null> {
  if (!token || token.length < 20 || token.length > 80) return null;
  await ensureCacsTables();
  const db = await getDb();
  const r = rowsOf(
    await db.execute(sql`
      ${SELECT_TASK} WHERE t."invite_token_hash" = ${hashInviteToken(token)} AND t."status" = 'invited'
        AND (t."invite_expires_at" IS NULL OR t."invite_expires_at" > now()) LIMIT 1`),
  )[0];
  return r ? toTask(r) : null;
}

/** Accepting an invite: the task goes to the firm, the token stops working and the firm is linked to the company. */
export async function acceptInvite(task: CacsTask, firmId: string): Promise<boolean> {
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      UPDATE "cacs_tasks" SET "status" = 'assigned', "assignee_firm_id" = ${firmId}::uuid, "invite_token_hash" = NULL, "updated_at" = now()
      WHERE "id" = ${task.id} AND "status" = 'invited' RETURNING "id"`),
  );
  if (rows.length === 0) return false;
  await linkFirm(task.opsCompanyId, firmId, task.companyFirmId);
  // Other open invites from the same company to the same email follow along.
  if (task.inviteEmail) {
    await db.execute(sql`
      UPDATE "cacs_tasks" SET "status" = 'assigned', "assignee_firm_id" = ${firmId}::uuid, "invite_token_hash" = NULL, "updated_at" = now()
      WHERE "ops_company_id" = ${task.opsCompanyId} AND "status" = 'invited' AND lower("invite_email") = lower(${task.inviteEmail})`);
  }
  return true;
}

// ---------- Platform team (Hire a CA/CS) ----------

export async function listHireRequests(): Promise<CacsTask[]> {
  await ensureCacsTables();
  const db = await getDb();
  return rowsOf(await db.execute(sql`${SELECT_TASK} WHERE t."status" = 'hire_requested' ORDER BY t."created_at" ASC LIMIT 200`)).map(toTask);
}

export async function assignHire(id: string, firmId: string): Promise<CacsTask | null> {
  await ensureCacsTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      UPDATE "cacs_tasks" SET "status" = 'assigned', "assignee_firm_id" = ${firmId}::uuid, "updated_at" = now()
      WHERE "id" = ${id} AND "status" = 'hire_requested' RETURNING "ops_company_id", "company_firm_id"`),
  );
  const r = rows[0];
  if (!r) return null;
  await linkFirm(str(r.ops_company_id), firmId, str(r.company_firm_id));
  return getTask(id);
}

// ---------- Compliance calendar, read across companies ----------

export interface DeadlineRow {
  id: string;
  companyId: string;
  companyName: string;
  title: string;
  authority: string;
  dueDate: string;
  status: string;
}

/** Unfiled calendar items for every operations company this firm owns (its own clients), up to a date. */
export async function listFirmDeadlines(firmId: string, until: string): Promise<DeadlineRow[]> {
  await ensureOpsTenancy();
  const db = await getDb();
  try {
    return rowsOf(
      await db.execute(sql`
        SELECT d."id", d."company_id", c."company_name", d."title", d."authority", d."due_date", d."status"
        FROM "ops_compliance_deadlines" d JOIN "company_letterheads" c ON c."id" = d."company_id"
        WHERE c."firm_id" = ${firmId}::uuid AND d."status" <> 'filed' AND d."due_date" <= ${until}
        ORDER BY d."due_date" ASC LIMIT 1000`),
    ).map((r) => ({
      id: str(r.id),
      companyId: str(r.company_id),
      companyName: str(r.company_name),
      title: str(r.title),
      authority: str(r.authority),
      dueDate: str(r.due_date),
      status: str(r.status),
    }));
  } catch {
    return [];
  }
}

/** Every calendar item of one operations company. */
export async function listDeadlinesFor(opsCompanyId: string): Promise<DeadlineRow[]> {
  await ensureOpsTenancy();
  const db = await getDb();
  try {
    return rowsOf(
      await db.execute(sql`
        SELECT d."id", d."company_id", c."company_name", d."title", d."authority", d."due_date", d."status"
        FROM "ops_compliance_deadlines" d JOIN "company_letterheads" c ON c."id" = d."company_id"
        WHERE d."company_id" = ${opsCompanyId} ORDER BY d."due_date" ASC LIMIT 500`),
    ).map((r) => ({
      id: str(r.id),
      companyId: str(r.company_id),
      companyName: str(r.company_name),
      title: str(r.title),
      authority: str(r.authority),
      dueDate: str(r.due_date),
      status: str(r.status),
    }));
  } catch {
    return [];
  }
}

/** One calendar item, only if it belongs to this operations company. */
export async function getDeadline(opsCompanyId: string, deadlineId: string): Promise<DeadlineRow | null> {
  const rows = await listDeadlinesFor(opsCompanyId);
  return rows.find((d) => d.id === deadlineId) ?? null;
}

/** Marks a calendar item filed when the CA/CS finishes the task (company id checked in the WHERE). */
export async function markDeadlineFiled(opsCompanyId: string, deadlineId: string): Promise<void> {
  const db = await getDb();
  await db.execute(sql`UPDATE "ops_compliance_deadlines" SET "status" = 'filed' WHERE "id" = ${deadlineId} AND "company_id" = ${opsCompanyId}`);
}

/** Operations companies owned by this firm (its own clients), id -> name. */
export async function listFirmOpsCompanies(firmId: string): Promise<Array<{ id: string; name: string; cin: string }>> {
  await ensureOpsTenancy();
  const db = await getDb();
  return rowsOf(
    await db.execute(sql`SELECT "id", "company_name", "cin" FROM "company_letterheads" WHERE "firm_id" = ${firmId}::uuid ORDER BY "company_name" ASC`),
  ).map((r) => ({ id: str(r.id), name: str(r.company_name), cin: str(r.cin) }));
}

/** The operations company linked to a cap-table company (same organisation, same name). */
export async function opsCompanyForStartup(firmId: string, name: string): Promise<string | null> {
  await ensureOpsTenancy();
  const db = await getDb();
  const r = rowsOf(
    await db.execute(sql`SELECT "id" FROM "company_letterheads" WHERE "firm_id" = ${firmId}::uuid AND "company_name" = ${name} LIMIT 1`),
  )[0];
  return r ? str(r.id) : null;
}

export function openCount(tasks: CacsTask[]): number {
  return tasks.filter((t) => isOpen(t.status)).length;
}

/**
 * The operations profile (letterhead, vault, calendar) for a firm's cap-table client, created on first use with
 * only what the firm already holds (name, CIN). Nothing is invented.
 */
export async function ensureOpsForStartup(firmId: string, client: { name: string; cin: string; country?: string }): Promise<string> {
  const existing = await opsCompanyForStartup(firmId, client.name);
  if (existing) return existing;
  const company = await createCompany({ companyName: client.name, domain: "", jurisdiction: (client.country || "IN") as CompanyJurisdiction, cin: client.cin });
  await assignOpsCompanyToFirm(company.id, firmId);
  return company.id;
}
