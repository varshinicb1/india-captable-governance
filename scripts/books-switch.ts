/**
 * Turn books (MyCA) on or off for one company. Every company starts off.
 *
 *   DATABASE_URL=... DB_DRIVER=neon-http NODE_USE_ENV_PROXY=1 npx tsx scripts/books-switch.ts list
 *   ... scripts/books-switch.ts on <company-slug>
 *   ... scripts/books-switch.ts off <company-slug>
 *
 * Off hides books at once and stops every pass for the company. The connection is kept, so on brings it back.
 * Nothing shows anywhere until MYCA_API_URL and MYCA_LINK_PRIVATE_KEY are set too (docs/books-myca.md).
 */
import { eq, inArray } from "drizzle-orm";
import { getDb, schema } from "../src/db";
import { listBooksLinks, setBooksSwitch } from "../src/lib/books/store";

async function main() {
  const [cmd, slug] = process.argv.slice(2);
  const db = await getDb();
  if (cmd === "list") {
    const all = await db.select({ id: schema.startups.id }).from(schema.startups);
    const links = await listBooksLinks(all.map((s) => s.id));
    if (links.size === 0) return console.log("Books are off for every company.");
    const rows = await db.select({ id: schema.startups.id, slug: schema.startups.slug }).from(schema.startups).where(inArray(schema.startups.id, [...links.keys()]));
    for (const r of rows) console.log(`${links.get(r.id)!.status.padEnd(7)} ${r.slug}`);
    return;
  }
  if ((cmd !== "on" && cmd !== "off") || !slug) {
    console.log("Usage: books-switch.ts list | on <company-slug> | off <company-slug>");
    process.exitCode = 1;
    return;
  }
  const [company] = await db.select().from(schema.startups).where(eq(schema.startups.slug, slug)).limit(1);
  if (!company) throw new Error(`No company with the slug "${slug}".`);
  if (cmd === "on" && company.country !== "IN") throw new Error("Books are for companies in India only.");
  await setBooksSwitch(company.id, cmd === "on", "scripts/books-switch.ts");
  console.log(`Books are ${cmd} for ${company.slug}.`);
}

main().then(
  () => process.exit(process.exitCode ?? 0),
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
