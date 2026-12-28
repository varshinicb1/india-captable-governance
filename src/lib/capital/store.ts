import { realDate } from "@/lib/input";
import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import type { CapitalEntry } from "./capital";

/**
 * Company-secretary records about money that the securities ledger can't hold by itself:
 * application money received, valuation reports, ESOP exercises and dividends.
 * One row per record, scoped to a cap-table company (startup_id). Created lazily, like the ops tables.
 */
let ready: Promise<void> | null = null;

export function ensureCapitalTable(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const db = await getDb();
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "capital_entries" (
          "id" text PRIMARY KEY,
          "startup_id" uuid NOT NULL,
          "kind" text NOT NULL,
          "entry_date" text NOT NULL,
          "data" jsonb NOT NULL DEFAULT '{}'::jsonb,
          "created_by" text NOT NULL DEFAULT '',
          "created_at" timestamptz NOT NULL DEFAULT now(),
          "deleted_at" timestamptz
        )
      `);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "capital_entries_startup_idx" ON "capital_entries" ("startup_id", "entry_date")`);
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  if (res && typeof res === "object" && "rows" in res && Array.isArray((res as { rows: unknown }).rows)) {
    return (res as { rows: Array<Record<string, unknown>> }).rows;
  }
  return [];
}

const isoDate = realDate();
const name = z.string().trim().min(1).max(160);
const money = z.coerce.number().min(0).max(1e13);

export const capitalEntrySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("receipt"),
    entryDate: isoDate,
    data: z.object({
      holder: name,
      series: name,
      amountInr: money.refine((n) => n > 0, "Enter the amount received"),
      mode: z.enum(["bank", "foreign_remittance", "other"]).default("bank"),
      reference: z.string().trim().max(120).optional(),
      eventId: z.string().uuid().nullable().optional(),
    }),
  }),
  z.object({
    kind: z.literal("valuation"),
    entryDate: isoDate,
    data: z.object({
      fmvPerShareInr: money.refine((n) => n > 0, "Enter the fair value per share"),
      method: z.enum(["dcf", "nav", "comparable", "other"]).default("dcf"),
      valuer: name,
      valuerType: z.enum(["merchant_banker", "registered_valuer", "chartered_accountant", "other"]).default("merchant_banker"),
      purpose: z.enum(["share_issue", "esop", "fema", "other"]).default("share_issue"),
      reportRef: z.string().trim().max(120).optional(),
    }),
  }),
  z.object({
    kind: z.literal("exercise"),
    entryDate: isoDate,
    data: z.object({
      holder: name,
      series: name,
      options: money.refine((n) => n > 0, "Enter the options exercised").refine(Number.isInteger, "Options must be a whole number."),
      strikeInr: money,
      fmvInr: money,
      paidInr: money,
    }),
  }),
  z.object({
    kind: z.literal("dividend"),
    entryDate: isoDate,
    data: z.object({
      series: name,
      perShareInr: money.refine((n) => n > 0, "Enter the dividend per share"),
      sharesEligible: money.refine(Number.isInteger, "Shares must be a whole number."),
      kind: z.enum(["interim", "final"]).default("final"),
      paidOn: isoDate.nullable().optional(),
    }),
  }),
  z.object({
    kind: z.literal("vesting"),
    entryDate: isoDate,
    data: z.object({
      holder: name,
      series: name,
      totalMonths: z.coerce.number().int().min(1).max(240),
      cliffMonths: z.coerce.number().int().min(0).max(120),
      frequencyMonths: z.union([z.literal(1), z.literal(3), z.literal(12)]).default(1),
    }),
  }),
]);

export type CapitalEntryInput = z.infer<typeof capitalEntrySchema>;

export async function listCapitalEntries(startupId: string): Promise<CapitalEntry[]> {
  await ensureCapitalTable();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(
      sql`SELECT * FROM "capital_entries" WHERE "startup_id" = ${startupId} AND "deleted_at" IS NULL ORDER BY "entry_date" DESC, "created_at" DESC`,
    ),
  );
  return rows.map((r) => ({
    id: String(r.id),
    kind: String(r.kind),
    entryDate: String(r.entry_date),
    data: (typeof r.data === "string" ? JSON.parse(r.data) : r.data) as Record<string, unknown>,
    createdAt: r.created_at ? new Date(String(r.created_at)).toISOString() : undefined,
  })) as unknown as CapitalEntry[];
}

export async function createCapitalEntry(startupId: string, input: CapitalEntryInput, actor: string): Promise<CapitalEntry> {
  await ensureCapitalTable();
  const db = await getDb();
  const id = `cap_${crypto.randomBytes(6).toString("hex")}`;
  await db.execute(sql`
    INSERT INTO "capital_entries" ("id", "startup_id", "kind", "entry_date", "data", "created_by")
    VALUES (${id}, ${startupId}, ${input.kind}, ${input.entryDate}, ${JSON.stringify(input.data)}::jsonb, ${actor})
  `);
  return { id, ...input } as CapitalEntry;
}

/** Soft delete: the row stays for the audit trail and can be restored. Scoped to the company so ids can't cross tenants. */
export async function archiveCapitalEntry(startupId: string, id: string): Promise<boolean> {
  await ensureCapitalTable();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(
      sql`UPDATE "capital_entries" SET "deleted_at" = now() WHERE "id" = ${id} AND "startup_id" = ${startupId} AND "deleted_at" IS NULL RETURNING "id"`,
    ),
  );
  return rows.length > 0;
}
