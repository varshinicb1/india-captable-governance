import { applyMemberAccess, listMemberAccessForUser } from "./member-access";
import { sql } from "drizzle-orm";
import { POLICY_HEADER } from "@/lib/security/org-policy";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { DEMO_SEED_EMAIL } from "@/db/access-ddl";
import { createCompany, ensureOpsTables, listCompanies, type CompanyLetterhead } from "@/lib/ops/store";
import { ensureExtendedOpsTables } from "@/lib/ops/extended-store";
import { requirePermission, type AccessContext, type GuardResult } from "./guard";
import { ANY_OPS_READ, docCategoryArea, hasAnyPermission, opsAreaPermissions, orgPermissions, type OpsArea } from "./rbac";

/**
 * Tenant isolation for the company-operations workspace (letterheads, HR, finance, invoices, contractors,
 * board meetings, compliance calendar). Each ops company belongs to one organisation via
 * company_letterheads.firm_id; every request is checked against the caller's role in that organisation.
 */

function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  const r = (res as { rows?: unknown[] })?.rows;
  return Array.isArray(r) ? (r as Array<Record<string, unknown>>) : [];
}

let ready: Promise<void> | null = null;
export async function ensureOpsTenancy(): Promise<void> {
  ready ??= (async () => {
    await ensureOpsTables();
    await ensureExtendedOpsTables();
    const db = await getDb();
    await db.execute(sql`ALTER TABLE "company_letterheads" ADD COLUMN IF NOT EXISTS "firm_id" uuid`);
    // The cap-table company this profile belongs to. Set by src/lib/ops/company-link.ts, never guessed from a shared name.
    await db.execute(sql`ALTER TABLE "company_letterheads" ADD COLUMN IF NOT EXISTS "startup_id" uuid REFERENCES "startups"("id") ON DELETE SET NULL`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS "company_letterheads_startup_uq" ON "company_letterheads" ("startup_id") WHERE "startup_id" IS NOT NULL`);
    // Sample companies created before tenancy belong to the demo organisation.
    await db.execute(sql`
      UPDATE "company_letterheads" SET "firm_id" = (
        SELECT m."firm_id" FROM "org_memberships" m JOIN "workspace_users" u ON u."id" = m."user_id"
        WHERE u."email" = ${DEMO_SEED_EMAIL} AND m."role" = 'owner' LIMIT 1
      ) WHERE "firm_id" IS NULL`);
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

/** Ops company ids (with names) the user may see with ops:read, across their organisations. */
export async function listOpsCompanyIdsForUser(ctx: Pick<AccessContext, "memberships"> & Partial<Pick<AccessContext, "userId">>): Promise<Map<string, string>> {
  await ensureOpsTenancy();
  const overrides = ctx.memberships.orgs.length > 0 && "userId" in ctx ? await listMemberAccessForUser(String((ctx as { userId: string }).userId)) : new Map();
  const firmIds = ctx.memberships.orgs
    .filter((o) => hasAnyPermission(applyMemberAccess(o.role, overrides.get(o.firmId)), ANY_OPS_READ))
    .map((o) => o.firmId);
  const out = new Map<string, string>();
  if (firmIds.length === 0) return out;
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`SELECT "id", "firm_id" FROM "company_letterheads" WHERE "firm_id" IN (${sql.join(firmIds.map((f) => sql`${f}::uuid`), sql`, `)})`),
  );
  for (const r of rows) out.set(String(r.id), String(r.firm_id));
  return out;
}

export interface OpsContext extends AccessContext {
  /** The ops company the request is about (always one the caller may access). */
  companyId: string;
}

/**
 * Which operations area each kind of record belongs to. A Finance member opens invoices but not payroll;
 * HR opens payroll but not the books; Legal opens contracts; the Company Secretary opens board work.
 * Omitting the area (letterhead, org chart, dashboard) needs the all-areas ops permission to write, and any
 * area to read.
 */
export type { OpsArea };

/**
 * Checks access to an ops company. With no companyId, falls back to the first ops company in the caller's
 * active organisation. Companies outside the caller's organisations are reported as not found.
 */
export async function requireOpsAccess(
  req: Request,
  mode: "read" | "write",
  companyId?: string | null,
  area?: OpsArea | null,
): Promise<GuardResult<OpsContext>> {
  await ensureOpsTenancy();
  // Reading a page without a specific area (dashboard, letterhead) is open to anyone in any area;
  // writing without an area needs the all-areas permission.
  const perm = area ? opsAreaPermissions(mode, area) : mode === "read" ? ANY_OPS_READ : opsAreaPermissions("write");
  const base = await requirePermission(req, perm, {}, { anyOf: true });
  const db = await getDb();
  let targetId = companyId?.trim() || null;
  let firmId: string | null = null;
  if (targetId) {
    const rows = rowsOf(await db.execute(sql`SELECT "firm_id" FROM "company_letterheads" WHERE "id" = ${targetId} LIMIT 1`));
    firmId = rows[0]?.firm_id ? String(rows[0].firm_id) : null;
  } else if (base.ok) {
    const rows = rowsOf(
      await db.execute(
        sql`SELECT "id" FROM "company_letterheads" WHERE "firm_id" = ${base.ctx.firmId}::uuid ORDER BY "id" ASC LIMIT 1`,
      ),
    );
    targetId = rows[0]?.id ? String(rows[0].id) : null;
    firmId = base.ctx.firmId;
    if (!targetId && firmId && (base.ctx.permissions.has("ops:write") || base.ctx.permissions.has("secretarial:write"))) {
      targetId = await provisionOpsCompany(firmId);
    }
  }
  if (!targetId || !firmId) {
    if (!base.ok) return base;
    return { ok: false, response: NextResponse.json({ error: "Company not found.", code: "not_found" }, { status: 404 }) };
  }
  const scoped = await requirePermission(req, perm, { firmId }, { anyOf: true });
  if (!scoped.ok) {
    if (scoped.response.headers.get(POLICY_HEADER)) return scoped;
    return { ok: false, response: NextResponse.json({ error: "Company not found.", code: "not_found" }, { status: 404 }) };
  }
  return { ok: true, ctx: { ...scoped.ctx, companyId: targetId } };
}

const RECORD_TABLES = {
  ops_documents: "ops_documents",
  hr_employees: "hr_employees",
  finance_transactions: "finance_transactions",
  ops_invoices: "ops_invoices",
  ops_contractors: "ops_contractors",
  ops_board_meetings: "ops_board_meetings",
  ops_compliance_deadlines: "ops_compliance_deadlines",
} as const;

/** Resolves the ops company that owns a record, then checks access to it. */
export async function requireOpsRecordAccess(
  req: Request,
  mode: "read" | "write",
  table: keyof typeof RECORD_TABLES,
  recordId: string,
  area?: OpsArea | null,
): Promise<GuardResult<OpsContext>> {
  await ensureOpsTenancy();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(
      table === "ops_documents"
        ? sql`SELECT "company_id", "category" FROM "ops_documents" WHERE "id" = ${recordId} LIMIT 1`
        : sql`SELECT "company_id" FROM ${sql.identifier(RECORD_TABLES[table])} WHERE "id" = ${recordId} LIMIT 1`,
    ),
  );
  const companyId = rows[0]?.company_id ? String(rows[0].company_id) : null;
  // A vault document belongs to the area of its category (HR, secretarial or legal).
  if (table === "ops_documents" && rows[0] && area === undefined) area = docCategoryArea(String(rows[0].category ?? "legal"));
  if (!companyId) {
    const base = await requirePermission(req, area ? opsAreaPermissions(mode, area) : ANY_OPS_READ, {}, { anyOf: true });
    if (!base.ok) return base;
    return { ok: false, response: NextResponse.json({ error: "Not found.", code: "not_found" }, { status: 404 }) };
  }
  return requireOpsAccess(req, mode, companyId, area);
}

/** Tags a newly created ops company with the organisation that created it. */
export async function assignOpsCompanyToFirm(companyId: string, firmId: string): Promise<void> {
  await ensureOpsTenancy();
  const db = await getDb();
  await db.execute(sql`UPDATE "company_letterheads" SET "firm_id" = ${firmId}::uuid WHERE "id" = ${companyId}`);
}

/** The ops companies (letterheads) visible to this user. */
export async function listCompaniesForUser(ctx: Pick<AccessContext, "memberships">): Promise<CompanyLetterhead[]> {
  const allowed = await listOpsCompanyIdsForUser(ctx);
  return (await listCompanies()).filter((c) => allowed.has(c.id));
}

/**
 * A new organisation has no operations profile yet. Create one named after the organisation, with
 * statutory fields left blank for the user to fill in (no placeholder registration numbers).
 */
async function provisionOpsCompany(firmId: string): Promise<string> {
  const db = await getDb();
  const firm = rowsOf(await db.execute(sql`SELECT "name", "country" FROM "firms" WHERE "id" = ${firmId}::uuid LIMIT 1`))[0];
  const name = String(firm?.name ?? "My company");
  const country = /^[A-Z]{2}$/.test(String(firm?.country ?? "")) ? String(firm!.country) : "IN";
  const company = await createCompany({ companyName: name, domain: "", jurisdiction: country });
  await db.execute(sql`
    UPDATE "company_letterheads" SET "firm_id" = ${firmId}::uuid, "domain" = '', "cin" = '', "gstin" = '',
      "registered_address" = '', "email" = '', "phone" = '', "website" = '', "signatory_name" = '', "footer_note" = ''
    WHERE "id" = ${company.id}`);
  return company.id;
}
