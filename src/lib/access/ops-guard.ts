import { applyMemberAccess, getMemberAccess, listMemberAccessForUser, memberMayOpenCompany } from "./member-access";
import { sql } from "drizzle-orm";
import { POLICY_HEADER } from "@/lib/security/org-policy";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { DEMO_SEED_EMAIL } from "@/db/access-ddl";
import { createCompany, ensureOpsTables, listCompanies, type CompanyLetterhead } from "@/lib/ops/store";
import { ensureExtendedOpsTables } from "@/lib/ops/extended-store";
import { requirePermission, requireSession, type AccessContext, type GuardResult } from "./guard";
import { ANY_OPS_READ, companyPermissions, docCategoryArea, hasAnyPermission, opsAreaPermissions, type OpsArea, type Permission } from "./rbac";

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

/**
 * An ops company and the cap-table company it stands for are the same business in two tables: the one it was
 * matched to (startup_id, see src/lib/ops/company-link.ts), and any in the same organisation with the same name.
 * A person needs access to all of them, so a match never opens more than the name alone would for a namesake.
 */
const SAME_COMPANY = sql`(c."startup_id" = s."id" OR lower(trim(c."company_name")) = lower(trim(s."name")))`;

/**
 * The cap-table companies an ops company stands for. Member limits and company roles are kept on that side, so
 * every check on an ops company goes through these ids. Empty for an organisation's own profile with no cap table.
 */
async function linkedStartupIds(opsCompanyId: string): Promise<string[]> {
  const db = await getDb();
  return rowsOf(
    await db.execute(sql`
      SELECT s."id" FROM "startups" s JOIN "company_letterheads" c
        ON c."firm_id" = s."firm_id" AND ${SAME_COMPANY}
      WHERE c."id" = ${opsCompanyId}`),
  ).map((r) => String(r.id));
}

type OpsReader = Pick<AccessContext, "memberships" | "userId">;

/** Every ops company where the user holds one of `anyOf` (and `also`, if given), in id order. */
async function reachableOpsCompanies(ctx: OpsReader, anyOf: Permission[], also?: Permission): Promise<Array<{ id: string; firmId: string; byCompanyRole: boolean }>> {
  await ensureOpsTenancy();
  const { orgs, companies } = ctx.memberships;
  const firmIds = [...new Set([...orgs, ...companies].map((m) => m.firmId))];
  if (firmIds.length === 0) return [];
  const overrides = orgs.length > 0 ? await listMemberAccessForUser(ctx.userId) : new Map();
  const orgRole = new Map(orgs.map((o) => [o.firmId, o.role]));
  const companyRole = new Map(companies.map((c) => [c.startupId, c.role]));
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      SELECT c."id", c."firm_id", s."id" AS "startup_id" FROM "company_letterheads" c
      LEFT JOIN "startups" s ON s."firm_id" = c."firm_id" AND ${SAME_COMPANY}
      WHERE c."firm_id" IN (${sql.join(firmIds.map((f) => sql`${f}::uuid`), sql`, `)}) ORDER BY c."id" ASC`),
  );
  const byOps = new Map<string, { firmId: string; startups: string[] }>();
  for (const r of rows) {
    const entry = byOps.get(String(r.id)) ?? { firmId: String(r.firm_id), startups: [] };
    if (r.startup_id) entry.startups.push(String(r.startup_id));
    byOps.set(String(r.id), entry);
  }
  const enough = (perms: ReadonlySet<Permission>) => hasAnyPermission(perms, anyOf) && (!also || perms.has(also));
  const out: Array<{ id: string; firmId: string; byCompanyRole: boolean }> = [];
  for (const [id, { firmId, startups }] of byOps) {
    const role = orgRole.get(firmId) ?? null;
    const access = overrides.get(firmId) ?? null;
    const unlimited = role === "owner" || (role !== null && !access?.companyIds);
    const ok = startups.length
      ? startups.every((sid) => {
          const perms = memberMayOpenCompany(role, access, sid) ? applyMemberAccess(role, access) : new Set<Permission>();
          for (const p of companyPermissions(companyRole.get(sid))) perms.add(p);
          return enough(perms);
        })
      : unlimited && enough(applyMemberAccess(role, access));
    if (ok) out.push({ id, firmId, byCompanyRole: startups.some((sid) => companyRole.has(sid)) });
  }
  return out;
}

/**
 * Ops companies the user may open, mapped to their organisation: by organisation role (within the member's
 * chosen companies) or by a role on the company itself. `also` narrows it to people with that permission too.
 */
export async function listOpsCompanyIdsForUser(ctx: OpsReader, also?: Permission): Promise<Map<string, string>> {
  return new Map((await reachableOpsCompanies(ctx, ANY_OPS_READ, also)).map((c) => [c.id, c.firmId]));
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

const companyNotFound = () =>
  ({ ok: false, response: NextResponse.json({ error: "Company not found.", code: "not_found" }, { status: 404 }) }) as const;

/** The access check for one known ops company, through the cap-table company it stands for. */
async function checkOpsCompany(req: Request, perm: Permission[], opsCompanyId: string, firmId: string): Promise<GuardResult<OpsContext>> {
  const linked = await linkedStartupIds(opsCompanyId);
  const scopes = linked.length ? linked.map((startupId) => ({ startupId })) : [{ firmId }];
  let ctx: AccessContext | null = null;
  for (const scope of scopes) {
    const g = await requirePermission(req, perm, scope, { anyOf: true });
    if (!g.ok) {
      // Not signed in, blocked by the organisation's sign-in rules, or read-only plan: say so. Otherwise don't
      // reveal that the company exists.
      return g.response.status === 401 || g.response.status === 402 || g.response.headers.get(POLICY_HEADER) ? g : companyNotFound();
    }
    ctx ??= g.ctx;
  }
  if (!ctx) return companyNotFound();
  // Without a cap-table company there is nothing to match a member's chosen companies against.
  if (linked.length === 0 && ctx.allowedStartupIds) return companyNotFound();
  let allowedStartupIds = ctx.allowedStartupIds;
  if (linked.length && ctx.orgRole !== "owner") {
    const limit = ctx.orgRole ? (await getMemberAccess(firmId, ctx.userId))?.companyIds : linked;
    allowedStartupIds = limit ? new Set(limit) : null;
  }
  return { ok: true, ctx: { ...ctx, allowedStartupIds, companyId: opsCompanyId } };
}

/**
 * Checks access to an ops company. With no companyId, falls back to the first ops company the caller may open
 * in their active organisation, or else one they hold a company role on. Companies the caller may not open
 * are reported as not found.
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
  const perm = !area && mode === "read" ? ANY_OPS_READ : opsAreaPermissions(mode, area);
  const wanted = companyId?.trim();
  if (wanted) {
    const db = await getDb();
    const [row] = rowsOf(await db.execute(sql`SELECT "firm_id" FROM "company_letterheads" WHERE "id" = ${wanted} LIMIT 1`));
    if (row?.firm_id) return checkOpsCompany(req, perm, wanted, String(row.firm_id));
    const base = await requirePermission(req, perm, {}, { anyOf: true });
    return base.ok ? companyNotFound() : base;
  }

  const base = await requirePermission(req, perm, {}, { anyOf: true });
  if (base.ok) {
    const { ctx } = base;
    const first = (await reachableOpsCompanies(ctx, perm)).find((c) => c.firmId === ctx.firmId);
    if (first) return checkOpsCompany(req, perm, first.id, first.firmId);
    const mayProvision = ctx.allowedStartupIds === null && (ctx.permissions.has("ops:write") || ctx.permissions.has("secretarial:write"));
    if (!mayProvision || !ctx.firmId || (await firmHasOpsCompany(ctx.firmId))) return companyNotFound();
    const id = await provisionOpsCompany(ctx.firmId);
    return checkOpsCompany(req, perm, id, ctx.firmId);
  }
  if (base.response.status !== 403 || base.response.headers.get(POLICY_HEADER)) return base;
  const session = await requireSession(req);
  if (!session.ok) return session;
  const reader = { memberships: session.ctx.memberships, userId: session.ctx.user.id };
  const own = (await reachableOpsCompanies(reader, perm)).find((c) => c.byCompanyRole);
  return own ? checkOpsCompany(req, perm, own.id, own.firmId) : base;
}

async function firmHasOpsCompany(firmId: string): Promise<boolean> {
  const db = await getDb();
  return rowsOf(await db.execute(sql`SELECT 1 FROM "company_letterheads" WHERE "firm_id" = ${firmId}::uuid LIMIT 1`)).length > 0;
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
export async function listCompaniesForUser(ctx: OpsReader): Promise<CompanyLetterhead[]> {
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
