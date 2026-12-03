import crypto from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { buildCapTable } from "@/lib/domain/captable";
import { toDomain } from "@/lib/queries";
import { getStartupAccess } from "@/lib/access/accounts";
import { appBaseUrlFromEnv, sendEmail } from "@/lib/email/mailer";
import { fmtNum } from "@/lib/format";
import { logger } from "@/lib/logger";
import type { ClosingState } from "./closing";

/**
 * Report tables (prefix report_): round closing checklists and monthly email reports.
 * Rows are keyed by company and cascade with it. Created lazily.
 */
let ready: Promise<void> | null = null;

export function ensureReportTables(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const db = await getDb();
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "report_rounds" (
          "id" text PRIMARY KEY,
          "startup_id" uuid NOT NULL REFERENCES "startups"("id") ON DELETE CASCADE,
          "name" text NOT NULL,
          "state" jsonb NOT NULL DEFAULT '{}'::jsonb,
          "created_at" timestamptz NOT NULL DEFAULT now(),
          "updated_at" timestamptz NOT NULL DEFAULT now()
        )
      `);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "report_rounds_startup_idx" ON "report_rounds" ("startup_id")`);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "report_schedules" (
          "startup_id" uuid NOT NULL REFERENCES "startups"("id") ON DELETE CASCADE,
          "user_id" uuid NOT NULL REFERENCES "workspace_users"("id") ON DELETE CASCADE,
          "frequency" text NOT NULL DEFAULT 'monthly',
          "last_sent_at" timestamptz,
          "created_at" timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY ("startup_id", "user_id")
        )
      `);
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

export const MAX_ROUNDS_PER_COMPANY = 20;

export interface ClosingRound {
  id: string;
  name: string;
  state: ClosingState;
  updatedAt: string;
}

function toRound(r: Record<string, unknown>): ClosingRound {
  const raw = (typeof r.state === "string" ? JSON.parse(r.state) : r.state) as Partial<ClosingState> | null;
  return {
    id: String(r.id),
    name: String(r.name),
    state: { items: raw?.items ?? {}, foreignInvestor: Boolean(raw?.foreignInvestor) },
    updatedAt: new Date(r.updated_at as string).toISOString(),
  };
}

export async function listRounds(startupId: string): Promise<ClosingRound[]> {
  await ensureReportTables();
  const db = await getDb();
  return rowsOf(await db.execute(sql`SELECT * FROM "report_rounds" WHERE "startup_id" = ${startupId} ORDER BY "created_at" DESC`)).map(toRound);
}

export async function createRound(startupId: string, name: string, foreignInvestor: boolean): Promise<ClosingRound | null> {
  await ensureReportTables();
  const db = await getDb();
  const count = rowsOf(await db.execute(sql`SELECT count(*)::int AS n FROM "report_rounds" WHERE "startup_id" = ${startupId}`));
  if (Number(count[0]?.n ?? 0) >= MAX_ROUNDS_PER_COMPANY) return null;
  const state: ClosingState = { items: {}, foreignInvestor };
  const rows = rowsOf(
    await db.execute(sql`
      INSERT INTO "report_rounds" ("id", "startup_id", "name", "state")
      VALUES (${crypto.randomUUID()}, ${startupId}, ${name}, ${JSON.stringify(state)}::jsonb)
      RETURNING *
    `),
  );
  return rows[0] ? toRound(rows[0]) : null;
}

/** Updates one round of this company only. */
export async function updateRound(startupId: string, roundId: string, mutate: (s: ClosingState) => ClosingState): Promise<ClosingRound | null> {
  await ensureReportTables();
  const db = await getDb();
  const cur = rowsOf(await db.execute(sql`SELECT * FROM "report_rounds" WHERE "id" = ${roundId} AND "startup_id" = ${startupId} LIMIT 1`));
  if (!cur[0]) return null;
  const next = mutate(toRound(cur[0]).state);
  const rows = rowsOf(
    await db.execute(sql`
      UPDATE "report_rounds" SET "state" = ${JSON.stringify(next)}::jsonb, "updated_at" = now()
      WHERE "id" = ${roundId} AND "startup_id" = ${startupId}
      RETURNING *
    `),
  );
  return rows[0] ? toRound(rows[0]) : null;
}

export async function deleteRound(startupId: string, roundId: string): Promise<boolean> {
  await ensureReportTables();
  const db = await getDb();
  const rows = rowsOf(await db.execute(sql`DELETE FROM "report_rounds" WHERE "id" = ${roundId} AND "startup_id" = ${startupId} RETURNING "id"`));
  return rows.length > 0;
}

// ---------- monthly email report ----------

export async function getSchedule(startupId: string, userId: string): Promise<{ frequency: string; lastSentAt: string | null } | null> {
  await ensureReportTables();
  const db = await getDb();
  const rows = rowsOf(await db.execute(sql`SELECT * FROM "report_schedules" WHERE "startup_id" = ${startupId} AND "user_id" = ${userId} LIMIT 1`));
  if (!rows[0]) return null;
  return { frequency: String(rows[0].frequency), lastSentAt: rows[0].last_sent_at ? new Date(rows[0].last_sent_at as string).toISOString() : null };
}

/** People can only subscribe themselves, so reports never go to an address outside the company's team. */
export async function setSchedule(startupId: string, userId: string, enabled: boolean): Promise<void> {
  await ensureReportTables();
  const db = await getDb();
  if (!enabled) {
    await db.execute(sql`DELETE FROM "report_schedules" WHERE "startup_id" = ${startupId} AND "user_id" = ${userId}`);
    return;
  }
  await db.execute(sql`
    INSERT INTO "report_schedules" ("startup_id", "user_id", "frequency") VALUES (${startupId}, ${userId}, 'monthly')
    ON CONFLICT ("startup_id", "user_id") DO NOTHING
  `);
}

const MONTH_MS = 28 * 86_400_000;

/** Plain-text monthly report for one company. Exported for tests. */
export async function buildMonthlyReport(startupId: string): Promise<{ subject: string; text: string; slug: string } | null> {
  const db = await getDb();
  const [s] = await db.select().from(schema.startups).where(eq(schema.startups.id, startupId)).limit(1);
  if (!s) return null;
  const inst = await db.select().from(schema.instruments).where(eq(schema.instruments.startupId, startupId));
  const cap = buildCapTable(inst.map(toDomain));
  const links = await db.select().from(schema.shareLinks).where(eq(schema.shareLinks.startupId, startupId));
  const now = Date.now();
  const activeLinks = links.filter((l) => !l.revokedAt && l.expiresAt.getTime() > now).length;
  const openQ = rowsOf(
    await db.execute(sql`SELECT count(*)::int AS n FROM "dr_questions" WHERE "startup_id" = ${startupId} AND "answer" IS NULL`).catch(() => []),
  );
  const month = new Date().toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  const top = cap.holdings
    .slice(0, 8)
    .map((h) => `  ${h.holder}: ${fmtNum(h.fdShares)} shares, ${h.fdPct.toFixed(2)}%`)
    .join("\n");
  const text = [
    `${s.name}: cap table and data room report for ${month}`,
    "",
    `Fully diluted shares: ${fmtNum(cap.totalFd)}`,
    `Issued shares: ${fmtNum(cap.totalIssued)}`,
    `ESOP pool: ${fmtNum(cap.totalEsopPool)} (${fmtNum(cap.unallocatedPool)} unallocated)`,
    cap.unconvertedNotes.length ? `Convertible notes outstanding: ₹${fmtNum(cap.unconvertedNotesInr)} across ${cap.unconvertedNotes.length}` : "",
    "",
    "Largest holders (fully diluted):",
    top || "  None recorded yet",
    "",
    `Active data-room links: ${activeLinks}`,
    `Data-room questions waiting for an answer: ${Number(openQ[0]?.n ?? 0)}`,
    "",
    "Open the Reports tab for the Excel cap table, board pack and registers book.",
    "You get this because you turned on the monthly report for this company. Turn it off on the same tab.",
  ]
    .filter((l, i, a) => l !== "" || a[i - 1] !== "")
    .join("\n");
  return { subject: `${s.name}: monthly cap table report`, text, slug: s.slug };
}

/**
 * Sends monthly reports that are due, a small batch per call so the daily cron stays inside the free CPU
 * budget. Access is re-checked at send time, so someone removed from the company stops getting reports.
 */
export async function sendDueReports(batch = 10): Promise<number> {
  await ensureReportTables();
  const db = await getDb();
  const cutoff = new Date(Date.now() - MONTH_MS).toISOString();
  const due = rowsOf(
    await db.execute(sql`
      SELECT "startup_id", "user_id" FROM "report_schedules"
      WHERE "last_sent_at" IS NULL OR "last_sent_at" < ${cutoff}
      ORDER BY "last_sent_at" NULLS FIRST LIMIT ${batch}
    `),
  );
  let sent = 0;
  for (const d of due) {
    const startupId = String(d.startup_id);
    const userId = String(d.user_id);
    try {
      // Claim first so a slow send can't be repeated by an overlapping run.
      await db.execute(sql`UPDATE "report_schedules" SET "last_sent_at" = now() WHERE "startup_id" = ${startupId} AND "user_id" = ${userId}`);
      const access = await getStartupAccess(userId, { startupId });
      if (!access || !access.permissions.has("captable:read")) {
        await db.execute(sql`DELETE FROM "report_schedules" WHERE "startup_id" = ${startupId} AND "user_id" = ${userId}`);
        continue;
      }
      const [user] = await db.select().from(schema.workspaceUsers).where(and(eq(schema.workspaceUsers.id, userId))).limit(1);
      const report = await buildMonthlyReport(startupId);
      if (!user?.email || !report) continue;
      await sendEmail({
        kind: "report",
        userId,
        to: user.email,
        subject: report.subject,
        text: report.text,
        action: { label: "Open reports", url: `${appBaseUrlFromEnv()}/startups/${report.slug}?tab=reports` },
      });
      sent++;
    } catch (err) {
      logger.warn("Monthly report failed", { error: err instanceof Error ? err.message : String(err) });
    }
  }
  return sent;
}
