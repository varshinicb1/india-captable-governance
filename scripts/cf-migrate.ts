/**
 * Runs Drizzle migrations, profile-column fixes and the first-run seed against DATABASE_URL.
 * The Cloudflare Worker skips these at runtime, so run this before each deploy:
 *   DATABASE_URL=postgres://... npx tsx scripts/cf-migrate.ts
 */
import { getDb } from "../src/db";

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  await getDb({ autoSeed: true });
  const { ensureOpsTables } = await import("../src/lib/ops/store");
  await ensureOpsTables();
  console.log("Database migrated and seeded.");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
