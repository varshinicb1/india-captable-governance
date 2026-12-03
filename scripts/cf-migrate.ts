/**
 * Runs Drizzle migrations, profile-column fixes and the first-run seed against DATABASE_URL.
 * The Cloudflare Worker skips these at runtime, so run this before each deploy:
 *   DATABASE_URL=postgres://... npx tsx scripts/cf-migrate.ts
 */
import { getDb } from "../src/db";

/**
 * Before touching the live schema, saves a Neon restore point (a branch named pre-migrate-<time>)
 * when NEON_API_KEY and NEON_PROJECT_ID are set. A bad migration is then undone from the Neon
 * console (Branches > pre-migrate-... > Restore) even after the free plan's 6-hour history window.
 * Keeps the 3 newest pre-migrate branches (the free plan allows 10 branches).
 */
async function saveRestorePoint() {
  const { NEON_API_KEY: key, NEON_PROJECT_ID: project } = process.env;
  if (!key || !project) {
    console.warn("NEON_API_KEY / NEON_PROJECT_ID not set: no pre-migration restore point (Neon keeps 6 hours of history).");
    return;
  }
  const api = `https://console.neon.tech/api/v2/projects/${project}/branches`;
  const headers = { authorization: `Bearer ${key}`, "content-type": "application/json" };
  const list = (await (await fetch(api, { headers })).json()) as { branches: { id: string; name: string; default?: boolean; created_at: string }[] };
  const main = list.branches.find((b) => b.default);
  if (!main) throw new Error("Neon project has no default branch");
  const name = `pre-migrate-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}`;
  const res = await fetch(api, { method: "POST", headers, body: JSON.stringify({ branch: { name, parent_id: main.id } }) });
  if (!res.ok) throw new Error(`could not create restore point: HTTP ${res.status} ${await res.text()}`);
  console.log(`Restore point saved: Neon branch ${name}`);
  const old = list.branches.filter((b) => b.name.startsWith("pre-migrate-")).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(2);
  for (const b of old) await fetch(`${api}/${b.id}`, { method: "DELETE", headers });
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  // The seed encrypts notes and PII. Without the production key they would be sealed with the
  // local demo key and the live site could not read them ("Authentication failed").
  if (!process.env.ENCRYPTION_MASTER_KEY) throw new Error("ENCRYPTION_MASTER_KEY (the Worker's value) is required");
  await saveRestorePoint();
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
