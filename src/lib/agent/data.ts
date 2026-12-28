import { companyLinksForFirm } from "@/lib/ops/company-link";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { deadlinesForCompanies, opsCompanyIdsForFirm } from "@/lib/security/deadline-feed";

/**
 * Read models shared by the public REST API (/api/v1) and the AI connector (/mcp).
 * Every function takes the caller's organisation id and only ever reads that organisation's companies.
 * Nothing here returns PAN, addresses, bank details, private notes or sealed fields.
 */

export type CompanyRow = typeof schema.startups.$inferSelect;

export function companyView(s: CompanyRow) {
  return {
    slug: s.slug,
    name: s.name,
    cin: s.cin,
    sector: s.sector,
    city: s.city,
    state: s.state,
    stage: s.stage,
    incorporationYear: s.incorporationYear,
    faceValueInr: s.faceValueInr,
    authorisedShares: s.authorisedShares,
    latestValuationInr: s.latestValuationInr,
  };
}

export async function listCompanies(firmId: string): Promise<CompanyRow[]> {
  const db = await getDb();
  return db.select().from(schema.startups).where(eq(schema.startups.firmId, firmId)).orderBy(asc(schema.startups.name));
}

/** A company in the organisation, or null (callers answer 404 so other organisations' slugs aren't revealed). */
export async function findCompany(firmId: string, slug: string): Promise<CompanyRow | null> {
  const db = await getDb();
  const [s] = await db
    .select()
    .from(schema.startups)
    .where(and(eq(schema.startups.slug, slug), eq(schema.startups.firmId, firmId)))
    .limit(1);
  return s ?? null;
}

const ISSUED_KINDS = new Set(["equity", "ccps"]);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Current holdings, one row per instrument, with each row's share of issued and fully diluted capital. */
export async function capTable(company: CompanyRow) {
  const db = await getDb();
  const rows = await db.select().from(schema.instruments).where(eq(schema.instruments.startupId, company.id)).orderBy(asc(schema.instruments.holder));
  const sharesIssued = rows.filter((r) => ISSUED_KINDS.has(r.kind)).reduce((n, r) => n + r.shares, 0);
  const fullyDiluted = rows.reduce((n, r) => n + Math.max(0, r.shares), 0);
  const data = rows.map((r) => ({
    id: r.id,
    holder: r.holder,
    holderType: r.holderType,
    kind: r.kind,
    series: r.series,
    shares: r.shares,
    vestedShares: r.vestedShares,
    pctIssued: ISSUED_KINDS.has(r.kind) && sharesIssued > 0 ? round2((r.shares / sharesIssued) * 100) : null,
    pctFullyDiluted: fullyDiluted > 0 ? round2((Math.max(0, r.shares) / fullyDiluted) * 100) : null,
    investedInr: r.investedInr,
    conversionRatio: r.conversionRatio,
    liquidationMultiple: r.liqMultiple,
    participating: r.participating,
    seniority: r.seniority,
    strikeInr: r.strikeInr,
    capInr: r.capInr,
    discountPct: r.discountPct,
    interestPct: r.interestPct,
    issueDate: r.issueDate,
  }));
  return { company: company.slug, asOf: new Date().toISOString(), totals: { instruments: rows.length, sharesIssued, fullyDiluted }, data };
}

/** The securities ledger (allotments, transfers, grants), oldest first. */
export async function shareLedger(company: CompanyRow, limit = 5000) {
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.securitiesEvents)
    .where(eq(schema.securitiesEvents.startupId, company.id))
    .orderBy(asc(schema.securitiesEvents.eventDate))
    .limit(Math.min(Math.max(1, limit), 5000));
  return {
    company: company.slug,
    data: rows.map((r) => ({
      id: r.id,
      eventType: r.eventType,
      eventDate: r.eventDate,
      kind: r.kind,
      series: r.series,
      holder: r.holder,
      counterparty: r.counterparty,
      quantity: r.quantity,
      pricePerUnit: r.pricePerUnit,
      amountInr: r.amountInr,
    })),
  };
}

/**
 * Compliance deadlines across the organisation, soonest first. `startupIds` keeps only those cap-table companies;
 * `companyIds` keeps only those company profiles.
 */
export async function deadlines(
  firmId: string,
  opts: { includeFiled?: boolean; companyIds?: string[]; startupIds?: ReadonlySet<string> | null; withinDays?: number | null } = {},
) {
  const links = opts.startupIds ? await companyLinksForFirm(firmId) : null;
  const ids = (opts.companyIds ?? (await opsCompanyIdsForFirm(firmId))).filter((id) => !links || opts.startupIds!.has(links.get(id) ?? ""));
  const all = await deadlinesForCompanies(ids, { includeDone: Boolean(opts.includeFiled) });
  const cutoff = opts.withinDays && opts.withinDays > 0 ? new Date(Date.now() + opts.withinDays * 86_400_000).toISOString().slice(0, 10) : null;
  return all
    .filter((d) => !cutoff || d.dueDate <= cutoff)
    .map(({ companyId: _c, ...d }) => d);
}

/** Secretarial drafts for a company, newest first. Bodies only when asked for one draft. */
export async function listDrafts(company: CompanyRow) {
  const db = await getDb();
  const rows = await db
    .select({ id: schema.drafts.id, type: schema.drafts.type, title: schema.drafts.title, status: schema.drafts.status, generator: schema.drafts.generator, reviewer: schema.drafts.reviewer, createdAt: schema.drafts.createdAt })
    .from(schema.drafts)
    .where(eq(schema.drafts.startupId, company.id))
    .orderBy(desc(schema.drafts.createdAt))
    .limit(100);
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
}

export async function getDraft(company: CompanyRow, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const db = await getDb();
  const [r] = await db
    .select({ id: schema.drafts.id, type: schema.drafts.type, title: schema.drafts.title, status: schema.drafts.status, body: schema.drafts.body, reviewer: schema.drafts.reviewer, createdAt: schema.drafts.createdAt })
    .from(schema.drafts)
    .where(and(eq(schema.drafts.id, id), eq(schema.drafts.startupId, company.id)))
    .limit(1);
  return r ? { ...r, createdAt: r.createdAt.toISOString() } : null;
}
