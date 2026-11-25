import { getDb } from "../src/db";
import { seedIfEmpty } from "../src/db/seed";

async function main() {
  const db = await getDb({ autoSeed: false });
  const seeded = await seedIfEmpty(db);
  console.log(
    seeded
      ? "Seeded synthetic demo CA/CS firm with 5 fictional Indian startups, instruments, secretarial drafts, and data-room links."
      : "Database already contains data; nothing seeded. Run `npm run db:reset` to reset local PGlite data.",
  );
  process.exit(0);
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
