import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureOpsTables } from "./store";

/** One payroll register (and one month-end close) per company and month. */

export type MonthlyJob = "payroll" | "close";

let ready: Promise<void> | null = null;
function ensureTable(): Promise<void> {
  ready ??= (async () => {
    await ensureOpsTables();
    const db = await getDb();
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "ops_monthly_runs" (
        "company_id" text NOT NULL,
        "job" text NOT NULL,
        "month" text NOT NULL,
        "document_id" text,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY ("company_id", "job", "month")
      )
    `);
  })().catch((err) => {
    ready = null;
    throw err;
  });
  return ready;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** Today's month in India, like 2026-12. */
export const thisMonth = (now = new Date()) => new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 7);

export const monthLabel = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

/** Reads "2026-10" or "October 2026" as 2026-10. Null when it isn't a month. */
export function parseMonth(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const iso = /^(20\d{2})-(0[1-9]|1[0-2])$/.exec(value.trim());
  if (iso) return iso[0];
  const named = /^([a-z]+) (20\d{2})$/i.exec(value.trim());
  const at = named ? MONTHS.indexOf(named[1]!.toLowerCase()) : -1;
  return at < 0 ? null : `${named![2]}-${String(at + 1).padStart(2, "0")}`;
}

/**
 * Takes the month for this company, or answers false when it was already run. A month is free again when its register
 * was deleted, or when a run stopped halfway more than a minute ago.
 */
export async function claimMonth(companyId: string, job: MonthlyJob, month: string): Promise<boolean> {
  await ensureTable();
  const db = await getDb();
  const res = await db.execute(sql`
    INSERT INTO "ops_monthly_runs" ("company_id", "job", "month") VALUES (${companyId}, ${job}, ${month})
    ON CONFLICT ("company_id", "job", "month") DO UPDATE SET "document_id" = NULL, "created_at" = now()
      WHERE ("ops_monthly_runs"."document_id" IS NULL AND "ops_monthly_runs"."created_at" < now() - interval '1 minute')
         OR ("ops_monthly_runs"."document_id" IS NOT NULL
             AND NOT EXISTS (SELECT 1 FROM "ops_documents" d WHERE d."id" = "ops_monthly_runs"."document_id"))
    RETURNING "month"
  `);
  return (Array.isArray(res) ? res : (res as { rows: unknown[] }).rows).length > 0;
}

export async function finishMonth(companyId: string, job: MonthlyJob, month: string, documentId: string): Promise<void> {
  const db = await getDb();
  await db.execute(sql`UPDATE "ops_monthly_runs" SET "document_id" = ${documentId} WHERE "company_id" = ${companyId} AND "job" = ${job} AND "month" = ${month}`);
}

export async function freeMonth(companyId: string, job: MonthlyJob, month: string): Promise<void> {
  const db = await getDb();
  await db.execute(sql`DELETE FROM "ops_monthly_runs" WHERE "company_id" = ${companyId} AND "job" = ${job} AND "month" = ${month} AND "document_id" IS NULL`);
}
