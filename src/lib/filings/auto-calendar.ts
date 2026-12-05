import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { statutoryDeadlines, type StatutoryItem } from "./statutory-calendar";
import { loadPack, packSummary, resolvePackCode } from "@/jurisdictions/registry";
import { listOverrides, overrideMap } from "@/lib/registers/g2-store";

/**
 * Fills an Indian company's compliance calendar with its recurring statutory deadlines (TDS, GST, PF/ESI,
 * advance tax, ROC annual filings), so a new company sees real dates without typing anything in.
 *
 * Rows get ids `auto_<company>_<key>`, so running this again only adds the next months' dates. Companies that
 * already keep their own calendar (any non-auto row, e.g. the demo and sample companies) are left alone.
 * Only future dates are added: we can't know what a new customer already filed.
 */

function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  const r = (res as { rows?: unknown[] })?.rows;
  return Array.isArray(r) ? (r as Array<Record<string, unknown>>) : [];
}

export const HORIZON_DAYS = 120;

/** Today's date in India (deadlines are Indian calendar days). */
export function todayInIndia(now = Date.now()): string {
  return new Date(now + 330 * 60_000).toISOString().slice(0, 10);
}

const addDaysIso = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

// One refresh per company per day per isolate is plenty.
const refreshed = new Map<string, string>();

export async function ensureAutoCalendar(companyId: string): Promise<number> {
  const today = todayInIndia();
  if (refreshed.get(companyId) === today) return 0;
  const db = await getDb();
  const company = rowsOf(
    await db.execute(sql`SELECT "jurisdiction", "gstin" FROM "company_letterheads" WHERE "id" = ${companyId} LIMIT 1`),
  )[0];
  if (!company) {
    refreshed.set(companyId, today);
    return 0;
  }
  // Outside India the company's jurisdiction pack lists the deadlines; the basic pack lists none.
  const country = String(company.jurisdiction);
  const fromPack = country !== "IN";
  if (fromPack && !packSummary(resolvePackCode({ country })).features.filings) {
    refreshed.set(companyId, today);
    return 0;
  }
  const manual = rowsOf(
    await db.execute(sql`SELECT 1 FROM "ops_compliance_deadlines" WHERE "company_id" = ${companyId} AND "id" NOT LIKE 'auto\_%' LIMIT 1`),
  );
  if (manual.length > 0) {
    refreshed.set(companyId, today);
    return 0;
  }
  const staff = rowsOf(await db.execute(sql`SELECT 1 FROM "hr_employees" WHERE "company_id" = ${companyId} LIMIT 1`));
  const items: StatutoryItem[] = fromPack
    ? await loadPack(resolvePackCode({ country })).then((p) =>
        p.filings.recurring(today, addDaysIso(today, HORIZON_DAYS), {
          entityType: p.entityTypes.find((e) => e.default)?.id ?? "company",
          indirectTax: String(company.gstin ?? "").trim().length > 0,
          payroll: staff.length > 0,
        }),
      )
    : statutoryDeadlines(today, addDaysIso(today, HORIZON_DAYS), {
        gst: String(company.gstin ?? "").trim().length === 15,
        payroll: staff.length > 0,
      });
  if (items.length === 0) return 0;
  // Government extensions (platform-wide, or set by the company's organisation) replace the standard dates.
  const firmId = rowsOf(
    await db.execute(sql`SELECT "firm_id" FROM "company_letterheads" WHERE "id" = ${companyId} LIMIT 1`).catch(() => []),
  )[0]?.firm_id;
  const overrides = overrideMap(await listOverrides(firmId ? String(firmId) : null).catch(() => []));
  for (const i of items) {
    const o = overrides.get(i.key);
    if (o) {
      i.dueDate = o.dueDate;
      i.frequency = `${i.frequency.replace(" · standard due date", "")} · extended${o.reference ? ` (${o.reference})` : ""}`.slice(0, 200);
    }
  }
  const soon = addDaysIso(today, 7);
  const values = items.map(
    (i) =>
      sql`(${`auto_${companyId}_${i.key}`.slice(0, 200)}, ${companyId}, ${i.title}, ${i.authority}, ${i.frequency}, ${i.dueDate}, ${i.penaltyRisk}, ${i.dueDate <= soon ? "due_soon" : "upcoming"})`,
  );
  const res = await db.execute(sql`
    INSERT INTO "ops_compliance_deadlines" ("id", "company_id", "title", "authority", "frequency", "due_date", "penalty_risk", "status")
    VALUES ${sql.join(values, sql`, `)}
    ON CONFLICT ("id") DO UPDATE SET "title" = EXCLUDED."title", "authority" = EXCLUDED."authority", "penalty_risk" = EXCLUDED."penalty_risk"
      WHERE "ops_compliance_deadlines"."title" IS DISTINCT FROM EXCLUDED."title"
         OR "ops_compliance_deadlines"."authority" IS DISTINCT FROM EXCLUDED."authority"
         OR "ops_compliance_deadlines"."penalty_risk" IS DISTINCT FROM EXCLUDED."penalty_risk"
    RETURNING "id", (xmax = 0) AS "inserted"`);
  refreshed.set(companyId, today);
  // Existing rows keep their date, status and any extension; only the wording follows the current rules
  // (for example the Income-tax Act 2025 form names). Count only the deadlines that are new.
  return rowsOf(res).filter((r) => r.inserted === true || r.inserted === "t").length;
}
