import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";

/**
 * Investor updates (roadmap item 28): a founder writes metrics, highlights and asks once, and every
 * investor of that company reads it in their portal. Stored per company in a runtime `portal_` table.
 */
let ready: Promise<void> | null = null;

export function ensureUpdatesTable(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const db = await getDb();
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "portal_updates" (
          "id" text PRIMARY KEY,
          "startup_id" uuid NOT NULL,
          "period" text NOT NULL,
          "title" text NOT NULL,
          "highlights" text NOT NULL DEFAULT '',
          "asks" text NOT NULL DEFAULT '',
          "metrics" jsonb NOT NULL DEFAULT '[]'::jsonb,
          "author" text NOT NULL,
          "created_at" timestamptz NOT NULL DEFAULT now(),
          "deleted_at" timestamptz
        )
      `);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "portal_updates_startup_idx" ON "portal_updates" ("startup_id", "created_at")`);
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

export const updateInputSchema = z.object({
  period: z.string().trim().min(1, "Which month or quarter is this for?").max(40),
  title: z.string().trim().min(1, "Give the update a title").max(140),
  highlights: z.string().trim().max(4000).default(""),
  asks: z.string().trim().max(2000).default(""),
  metrics: z
    .array(z.object({ label: z.string().trim().min(1).max(60), value: z.string().trim().min(1).max(60) }))
    .max(8)
    .default([]),
});
export type UpdateInput = z.infer<typeof updateInputSchema>;

export interface InvestorUpdate extends UpdateInput {
  id: string;
  author: string;
  createdAt: string;
}

function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  const r = (res as { rows?: unknown[] })?.rows;
  return Array.isArray(r) ? (r as Array<Record<string, unknown>>) : [];
}

function toUpdate(r: Record<string, unknown>): InvestorUpdate {
  const at = r.created_at;
  return {
    id: String(r.id),
    period: String(r.period),
    title: String(r.title),
    highlights: String(r.highlights ?? ""),
    asks: String(r.asks ?? ""),
    metrics: (typeof r.metrics === "string" ? JSON.parse(r.metrics) : (r.metrics ?? [])) as UpdateInput["metrics"],
    author: String(r.author),
    createdAt: at instanceof Date ? at.toISOString() : String(at),
  };
}

export async function listUpdates(startupId: string, limit = 12): Promise<InvestorUpdate[]> {
  await ensureUpdatesTable();
  const db = await getDb();
  const res = await db.execute(
    sql`SELECT * FROM "portal_updates" WHERE "startup_id" = ${startupId} AND "deleted_at" IS NULL ORDER BY "created_at" DESC LIMIT ${limit}`,
  );
  return rowsOf(res).map(toUpdate);
}

export async function createUpdate(startupId: string, input: UpdateInput, author: string): Promise<InvestorUpdate> {
  await ensureUpdatesTable();
  const db = await getDb();
  const id = crypto.randomUUID();
  const res = await db.execute(sql`
    INSERT INTO "portal_updates" ("id", "startup_id", "period", "title", "highlights", "asks", "metrics", "author")
    VALUES (${id}, ${startupId}, ${input.period}, ${input.title}, ${input.highlights}, ${input.asks}, ${JSON.stringify(input.metrics)}::jsonb, ${author})
    RETURNING *
  `);
  return toUpdate(rowsOf(res)[0]!);
}

export async function archiveUpdate(startupId: string, id: string): Promise<boolean> {
  await ensureUpdatesTable();
  const db = await getDb();
  const res = await db.execute(
    sql`UPDATE "portal_updates" SET "deleted_at" = now() WHERE "id" = ${id} AND "startup_id" = ${startupId} AND "deleted_at" IS NULL RETURNING "id"`,
  );
  return rowsOf(res).length > 0;
}
