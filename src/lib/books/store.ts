import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { rowsOf } from "@/lib/security/store";

/**
 * books_links: which company here has which books in MyCA, and whether books are switched on for it.
 * That is all it holds. Amounts, dates, setup answers and tokens are never saved here.
 *
 *   no row / "off"  books are switched off (how every company starts)
 *   "on"            switched on, not linked yet
 *   "linked"        switched on and linked to business_id
 *
 * The switch is turned by an operator (scripts/books-switch.ts), never by a customer.
 */

export type BooksStatus = "off" | "on" | "linked";
export interface BooksLink {
  status: BooksStatus;
  businessId: string | null;
  /** The day the books were first linked (YYYY-MM-DD). */
  linkedOn: string | null;
}

let ready: Promise<void> | null = null;

export function ensureBooksTable(): Promise<void> {
  ready ??= (async () => {
    const db = await getDb();
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "books_links" (
        "startup_id" uuid PRIMARY KEY REFERENCES "startups"("id") ON DELETE CASCADE,
        "business_id" uuid UNIQUE,
        "status" text NOT NULL DEFAULT 'off' CHECK ("status" IN ('off', 'on', 'linked')),
        "linked_at" timestamptz,
        "updated_by" text NOT NULL DEFAULT '',
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CHECK ("status" <> 'linked' OR "business_id" IS NOT NULL)
      )`);
  })().catch((err) => {
    ready = null;
    throw err;
  });
  return ready;
}

const uuids = (ids: string[]) => sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `);

/** The companies among `startupIds` with books switched on. */
export async function listBooksLinks(startupIds: string[]): Promise<Map<string, BooksLink>> {
  if (startupIds.length === 0) return new Map();
  await ensureBooksTable();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`SELECT "startup_id", "business_id", "status", to_char("linked_at" AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS "linked_on" FROM "books_links" WHERE "status" <> 'off' AND "startup_id" IN (${uuids(startupIds)})`),
  );
  return new Map(rows.map((r) => [String(r.startup_id), { status: r.status as BooksStatus, businessId: r.business_id ? String(r.business_id) : null, linkedOn: r.linked_on ? String(r.linked_on) : null }]));
}

export async function getBooksLink(startupId: string): Promise<BooksLink> {
  return (await listBooksLinks([startupId])).get(startupId) ?? { status: "off", businessId: null, linkedOn: null };
}

/** Turns books on or off for one company. A link made earlier is kept while off and comes back when on. */
export async function setBooksSwitch(startupId: string, on: boolean, by: string): Promise<void> {
  await ensureBooksTable();
  const db = await getDb();
  await db.execute(sql`
    INSERT INTO "books_links" ("startup_id", "status", "updated_by") VALUES (${startupId}::uuid, ${on ? "on" : "off"}, ${by})
    ON CONFLICT ("startup_id") DO UPDATE SET
      "status" = CASE WHEN ${on}::boolean THEN CASE WHEN "books_links"."business_id" IS NULL THEN 'on' ELSE 'linked' END ELSE 'off' END,
      "updated_by" = EXCLUDED."updated_by", "updated_at" = now()`);
}

/** Saves MyCA's id for this company's books, or clears it with null. Only while the switch is on. */
export async function saveBooksLink(startupId: string, businessId: string | null, by: string): Promise<boolean> {
  await ensureBooksTable();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      UPDATE "books_links" SET "business_id" = ${businessId}::uuid, "status" = ${businessId ? "linked" : "on"},
        "linked_at" = CASE WHEN ${businessId}::uuid IS NULL THEN NULL WHEN "business_id" = ${businessId}::uuid THEN "linked_at" ELSE now() END,
        "updated_by" = ${by}, "updated_at" = now()
      WHERE "startup_id" = ${startupId}::uuid AND "status" <> 'off' RETURNING "startup_id"`),
  );
  return rows.length > 0;
}
