/**
 * Runs Drizzle migrations, profile-column fixes and the first-run seed against DATABASE_URL.
 * The Cloudflare Worker skips these at runtime, so run this before each deploy:
 *   DATABASE_URL=postgres://... npx tsx scripts/cf-migrate.ts
 */
import { getDb } from "../src/db";

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  // The seed encrypts notes and PII. Without the production key they would be sealed with the
  // local demo key and the live site could not read them ("Authentication failed").
  if (!process.env.ENCRYPTION_MASTER_KEY) throw new Error("ENCRYPTION_MASTER_KEY (the Worker's value) is required");
  await getDb({ autoSeed: true });
  const { ensureOpsTables } = await import("../src/lib/ops/store");
  await ensureOpsTables();
  const { ensureExtendedOpsTables } = await import("../src/lib/ops/extended-store");
  await ensureExtendedOpsTables();
  const { ensureBillingSchema } = await import("../src/lib/billing/store");
  await ensureBillingSchema(await getDb());
  console.log("Database migrated and seeded.");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
