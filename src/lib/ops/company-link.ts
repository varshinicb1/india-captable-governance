import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { assignOpsCompanyToFirm, ensureOpsTenancy } from "@/lib/access/ops-guard";
import { createCompany, type CompanyJurisdiction } from "./store";

/**
 * Which cap-table company (startups.id) an operations profile (company_letterheads.id) belongs to.
 *
 * The answer is stored in company_letterheads.startup_id. Profiles made before that column existed are matched
 * once, by CIN or by name, and only when exactly one company fits. When a name fits several, nothing is saved and
 * a person chooses (POST /api/ops/company-link). Both sides always belong to the same organisation.
 */

export interface OpsSide {
  id: string;
  name: string;
  cin: string;
  startupId: string | null;
}
export interface CapSide {
  id: string;
  name: string;
  cin: string;
}
export interface CompanyResolution {
  startupId: string | null;
  /** The name fits more than one company, so a person has to say which. */
  several: boolean;
  /** Unlinked cap-table companies a person may pick from: the namesakes, or all of them when no name fits. */
  candidates: CapSide[];
}

const norm = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");
const CIN_RE = /^[A-Z]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/;
/** A real CIN, or null for blanks and placeholders such as "CIN pending". */
const realCin = (cin: string) => {
  const c = cin.trim().toUpperCase();
  return CIN_RE.test(c) ? c : null;
};

function fits(o: OpsSide, s: CapSide): boolean {
  const a = realCin(o.cin);
  const b = realCin(s.cin);
  if (a && b) return a === b;
  return norm(o.name) === norm(s.name);
}

/** Pure: the pairs that can be linked without asking anyone. */
export function matchCompanies(ops: OpsSide[], startups: CapSide[]): Array<{ opsId: string; startupId: string }> {
  const taken = new Set(ops.map((o) => o.startupId).filter(Boolean));
  const out: Array<{ opsId: string; startupId: string }> = [];
  for (const o of ops) {
    if (o.startupId) continue;
    // Linked namesakes count too: a shared name is never settled by elimination.
    const mine = startups.filter((s) => fits(o, s));
    if (mine.length !== 1 || taken.has(mine[0]!.id)) continue;
    if (ops.filter((x) => fits(x, mine[0]!)).length !== 1) continue;
    out.push({ opsId: o.id, startupId: mine[0]!.id });
  }
  return out;
}

function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  const r = (res as { rows?: unknown[] })?.rows;
  return Array.isArray(r) ? (r as Array<Record<string, unknown>>) : [];
}

async function loadFirm(firmId: string): Promise<{ ops: OpsSide[]; startups: CapSide[] }> {
  await ensureOpsTenancy();
  const db = await getDb();
  const [o, s] = await Promise.all([
    db.execute(sql`SELECT "id", "company_name", "cin", "startup_id" FROM "company_letterheads" WHERE "firm_id" = ${firmId}::uuid ORDER BY "id"`),
    db.execute(sql`SELECT "id", "name", "cin" FROM "startups" WHERE "firm_id" = ${firmId}::uuid ORDER BY "name", "id"`),
  ]);
  const startups = rowsOf(s).map((r) => ({ id: String(r.id), name: String(r.name), cin: String(r.cin ?? "") }));
  const known = new Set(startups.map((x) => x.id));
  const ops = rowsOf(o).map((r) => ({
    id: String(r.id),
    name: String(r.company_name),
    cin: String(r.cin ?? ""),
    // A link to a company outside this organisation is no link.
    startupId: r.startup_id && known.has(String(r.startup_id)) ? String(r.startup_id) : null,
  }));
  return { ops, startups };
}

/** Writes a link if both sides are still free. False when another request got there first. */
async function save(firmId: string, opsId: string, startupId: string, replace = false): Promise<boolean> {
  const db = await getDb();
  try {
    const res = await db.execute(sql`
      UPDATE "company_letterheads" SET "startup_id" = ${startupId}::uuid
      WHERE "id" = ${opsId} AND "firm_id" = ${firmId}::uuid AND (${replace}::boolean OR "startup_id" IS NULL)
        AND EXISTS (SELECT 1 FROM "startups" s WHERE s."id" = ${startupId}::uuid AND s."firm_id" = ${firmId}::uuid)
      RETURNING "id"`);
    return rowsOf(res).length > 0;
  } catch (err) {
    for (let e: unknown = err, i = 0; e && i < 4; e = (e as { cause?: unknown }).cause, i++) {
      if ((e as { code?: unknown }).code === "23505") return false;
    }
    throw err;
  }
}

async function loadLinked(firmId: string) {
  const data = await loadFirm(firmId);
  for (const m of matchCompanies(data.ops, data.startups)) {
    if (await save(firmId, m.opsId, m.startupId)) data.ops.find((o) => o.id === m.opsId)!.startupId = m.startupId;
  }
  return data;
}

/** Operations profile id -> cap-table company id, for a whole organisation. Unsettled profiles are left out. */
export async function companyLinksForFirm(firmId: string): Promise<Map<string, string>> {
  const { ops } = await loadLinked(firmId);
  return new Map(ops.filter((o) => o.startupId).map((o) => [o.id, o.startupId!]));
}

/** The cap-table company of one operations profile, or what a person can choose from. */
export async function resolveCompany(opsId: string): Promise<CompanyResolution> {
  await ensureOpsTenancy();
  const db = await getDb();
  const row = rowsOf(await db.execute(sql`SELECT "firm_id" FROM "company_letterheads" WHERE "id" = ${opsId} LIMIT 1`))[0];
  const none: CompanyResolution = { startupId: null, several: false, candidates: [] };
  if (!row?.firm_id) return none;
  const { ops, startups } = await loadLinked(String(row.firm_id));
  const me = ops.find((o) => o.id === opsId);
  if (!me) return none;
  if (me.startupId) return { startupId: me.startupId, several: false, candidates: [] };
  const taken = new Set(ops.map((o) => o.startupId));
  const free = startups.filter((s) => !taken.has(s.id));
  const named = free.filter((s) => fits(me, s));
  return { startupId: null, several: named.length > 0, candidates: named.length > 0 ? named : free };
}

/** Saves a person's choice. The caller has checked that they may edit both sides. */
export async function linkCompany(p: { firmId: string; opsId: string; startupId: string }): Promise<"linked" | "not_found" | "taken"> {
  const { ops, startups } = await loadFirm(p.firmId);
  const me = ops.find((o) => o.id === p.opsId);
  if (!me || !startups.some((s) => s.id === p.startupId)) return "not_found";
  if (me.startupId === p.startupId) return "linked";
  if (ops.some((o) => o.id !== p.opsId && o.startupId === p.startupId)) return "taken";
  return (await save(p.firmId, p.opsId, p.startupId, true)) ? "linked" : "taken";
}

/** The operations profile of a cap-table company, or null when there is none or it isn't settled. */
export async function opsCompanyForStartup(firmId: string, startupId: string): Promise<string | null> {
  for (const [opsId, sid] of await companyLinksForFirm(firmId)) if (sid === startupId) return opsId;
  return null;
}

/**
 * The operations profile (letterhead, vault, calendar) for a cap-table company, created on first use with only what
 * the organisation already holds (name, CIN). A profile that might belong to a namesake is never reused.
 */
export async function ensureOpsForStartup(firmId: string, client: { id: string; name: string; cin: string; country?: string }): Promise<string> {
  const existing = await opsCompanyForStartup(firmId, client.id);
  if (existing) return existing;
  const company = await createCompany({
    companyName: client.name,
    domain: "",
    jurisdiction: (client.country || "IN") as CompanyJurisdiction,
    cin: realCin(client.cin) ?? "",
  });
  await assignOpsCompanyToFirm(company.id, firmId);
  if (await save(firmId, company.id, client.id)) return company.id;
  // Another request linked a profile at the same moment: use that one and drop the spare.
  const winner = await opsCompanyForStartup(firmId, client.id);
  if (!winner) return company.id;
  const db = await getDb();
  await db.execute(sql`DELETE FROM "company_letterheads" WHERE "id" = ${company.id}`);
  return winner;
}
