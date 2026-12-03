/**
 * Give an organisation complimentary access, e.g. a design-partner firm.
 *
 *   npx tsx scripts/billing-comp.ts <firm-id> <starter|growth|scale|group_*|practice|practice_pro|practice_scale> [companies] [months]
 *   npx tsx scripts/billing-comp.ts <firm-id> none        # remove the comp
 *
 * Runs against DATABASE_URL (or the local PGlite database). There is deliberately
 * no HTTP endpoint for this.
 */
import { getDb, schema } from "../src/db";
import { isPlanCode, normalizeCompanyCount } from "../src/lib/billing/catalog";
import { ensureBillingSchema, setComp } from "../src/lib/billing/store";
import { eq } from "drizzle-orm";

async function main() {
  const [firmId, planArg, companiesArg, monthsArg] = process.argv.slice(2);
  if (!firmId || !planArg) {
    console.error("Usage: tsx scripts/billing-comp.ts <firm-id> <plan|none> [companies] [months]");
    process.exit(1);
  }
  const db = await getDb({ autoSeed: false });
  await ensureBillingSchema(db);
  const [firm] = await db.select().from(schema.firms).where(eq(schema.firms.id, firmId)).limit(1);
  if (!firm) throw new Error(`No firm with id ${firmId}`);
  if (planArg === "none") {
    await setComp(db, firmId, { plan: null, companies: null, until: null, reason: null });
    console.log(`Removed complimentary access for ${firm.name}`);
    return;
  }
  if (!isPlanCode(planArg)) throw new Error(`Unknown plan ${planArg}`);
  const companies = normalizeCompanyCount(planArg, Number(companiesArg ?? 1));
  const months = Number(monthsArg ?? 6);
  const until = new Date();
  until.setMonth(until.getMonth() + months);
  await setComp(db, firmId, { plan: planArg, companies, until, reason: "complimentary" });
  console.log(`${firm.name}: ${planArg} plan for ${companies} companies until ${until.toDateString()}`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
