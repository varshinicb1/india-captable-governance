import { asc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { ensureLedger, loadLedger, loadStakeholders, type StartupRow } from "@/lib/registers/ledger";
import { buildFilingPacks, type FilingCompany, type FilingPack } from "./packs";

export interface CompanyFilings {
  company: FilingCompany & { slug: string };
  packs: FilingPack[];
}

export function toFilingCompany(s: StartupRow): FilingCompany & { slug: string } {
  return {
    slug: s.slug,
    name: s.name,
    cin: s.cin,
    faceValueInr: s.faceValueInr,
    authorisedShares: s.authorisedShares,
    city: s.city,
    state: s.state,
  };
}

/** Builds every filing pack for one company from its ledger, profiles, drafts and saved review statuses. */
export async function getCompanyFilings(startup: StartupRow, today?: string): Promise<CompanyFilings> {
  const db = await getDb();
  await ensureLedger(db, startup);
  const [events, stakeholders, instruments, statuses, drafts] = await Promise.all([
    loadLedger(db, startup.id),
    loadStakeholders(db, startup.id),
    db.select().from(schema.instruments).where(eq(schema.instruments.startupId, startup.id)),
    db.select().from(schema.filingStatuses).where(eq(schema.filingStatuses.startupId, startup.id)),
    db.select({ type: schema.drafts.type, status: schema.drafts.status }).from(schema.drafts).where(eq(schema.drafts.startupId, startup.id)),
  ]);
  const company = toFilingCompany(startup);
  return {
    company,
    packs: buildFilingPacks({ company, events, instruments, stakeholders, statuses, drafts, today }),
  };
}

/** The firm-wide queue: every client's packs, most urgent first. */
export async function getFirmFilingQueue(today?: string, startupIds?: Set<string>): Promise<CompanyFilings[]> {
  const db = await getDb();
  if (startupIds && startupIds.size === 0) return [];
  const startups = startupIds
    ? await db.select().from(schema.startups).where(inArray(schema.startups.id, [...startupIds])).orderBy(asc(schema.startups.name))
    : await db.select().from(schema.startups).orderBy(asc(schema.startups.name));
  const out: CompanyFilings[] = [];
  for (const s of startups) out.push(await getCompanyFilings(s, today));
  return out;
}
