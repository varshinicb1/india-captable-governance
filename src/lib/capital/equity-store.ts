import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { ensureLedger, recordEvents, todayIso } from "@/lib/registers/ledger";
import { leaverOutcome } from "@/lib/domain/leaver";
import { poolTopUp } from "@/lib/domain/pool";
import type { Instrument } from "@/lib/domain/types";
import type { ClassTerms } from "@/lib/domain/share-classes";

/**
 * G1 equity records and actions.
 *  - equity_scenarios: saved Round Modeler inputs per company, for side-by-side comparison.
 *  - applyLeaver / applyPoolTopUp: change holdings and write the matching ledger events in one
 *    transaction, so the ESOP register (SH-6) shows the lapse and the pool stays right.
 * Every query is scoped by startup_id; callers pass the startup the guard resolved for the session.
 */
let ready: Promise<void> | null = null;

export function ensureEquityTables(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const db = await getDb();
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "equity_scenarios" (
          "id" text PRIMARY KEY,
          "startup_id" uuid NOT NULL,
          "kind" text NOT NULL DEFAULT 'round',
          "name" text NOT NULL,
          "inputs" jsonb NOT NULL DEFAULT '{}'::jsonb,
          "created_by" text NOT NULL DEFAULT '',
          "created_at" timestamptz NOT NULL DEFAULT now(),
          "deleted_at" timestamptz
        )
      `);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "equity_scenarios_startup_idx" ON "equity_scenarios" ("startup_id", "created_at")`);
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

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-03");
const crore = z.coerce.number().min(0).max(1e7);

export const roundScenarioSchema = z.object({
  preMoneyCr: crore.refine((n) => n > 0, "Enter a pre-money valuation"),
  investmentCr: crore,
  targetPoolPct: z.coerce.number().min(0).max(49),
  poolTiming: z.enum(["pre_money", "post_money"]),
  convertNotes: z.boolean(),
  investorName: z.string().trim().max(120),
  seriesLabel: z.string().trim().max(120),
});
export type RoundScenarioInputs = z.infer<typeof roundScenarioSchema>;

const perShare = z.coerce.number().min(0).max(1e9);
export const classTermsSchema = z
  .object({
    series: z.string().trim().min(1).max(80),
    votesPerShare: z.coerce.number().min(0).max(1000),
    issuePriceInr: perShare,
    calledUpInr: perShare,
    paidUpInr: perShare,
    sweat: z.boolean(),
    sweatIssuedOn: isoDate.nullable().optional(),
  })
  .refine((t) => t.calledUpInr <= t.issuePriceInr + 1e-9 && t.paidUpInr <= t.calledUpInr + 1e-9, "Paid ≤ called up ≤ issue price per share");

export const equityActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save_scenario"), name: z.string().trim().min(1, "Name the scenario").max(80), inputs: roundScenarioSchema }),
  z.object({
    action: z.literal("leaver"),
    instrumentId: z.string().uuid(),
    type: z.enum(["good", "bad", "death", "incapacity", "retirement"]),
    leavingDate: isoDate,
    vestedAtLeaving: z.coerce.number().min(0).max(1e12),
    exercised: z.coerce.number().min(0).max(1e12).default(0),
    exerciseWindowMonths: z.coerce.number().int().min(0).max(240).default(3),
    badLeaverForfeitsVested: z.boolean().default(true),
  }),
  z.object({ action: z.literal("class_terms"), terms: classTermsSchema }),
  z.object({ action: z.literal("pool_topup"), targetPct: z.coerce.number().min(0.5).max(49), series: z.string().trim().max(120).optional() }),
]);
export type EquityAction = z.infer<typeof equityActionSchema>;

export interface SavedScenario {
  id: string;
  name: string;
  kind: "round";
  inputs: RoundScenarioInputs;
  createdBy: string;
  createdAt: string;
}

export const MAX_SCENARIOS = 20;

export async function listScenarios(startupId: string): Promise<SavedScenario[]> {
  await ensureEquityTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`SELECT * FROM "equity_scenarios" WHERE "startup_id" = ${startupId} AND "kind" = 'round' AND "deleted_at" IS NULL ORDER BY "created_at" DESC LIMIT ${MAX_SCENARIOS}`),
  );
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    kind: "round",
    inputs: (typeof r.inputs === "string" ? JSON.parse(r.inputs) : r.inputs) as RoundScenarioInputs,
    createdBy: String(r.created_by ?? ""),
    createdAt: r.created_at ? new Date(String(r.created_at)).toISOString() : "",
  }));
}

export async function saveScenario(startupId: string, name: string, inputs: RoundScenarioInputs, actor: string): Promise<SavedScenario | { error: string }> {
  await ensureEquityTables();
  const db = await getDb();
  const count = rowsOf(await db.execute(sql`SELECT count(*)::int AS n FROM "equity_scenarios" WHERE "startup_id" = ${startupId} AND "kind" = 'round' AND "deleted_at" IS NULL`));
  if (Number(count[0]?.n ?? 0) >= MAX_SCENARIOS) return { error: `You can keep up to ${MAX_SCENARIOS} scenarios. Delete one first.` };
  const id = `scn_${crypto.randomBytes(6).toString("hex")}`;
  await db.execute(sql`
    INSERT INTO "equity_scenarios" ("id", "startup_id", "kind", "name", "inputs", "created_by")
    VALUES (${id}, ${startupId}, 'round', ${name}, ${JSON.stringify(inputs)}::jsonb, ${actor})
  `);
  return { id, name, kind: "round", inputs, createdBy: actor, createdAt: new Date().toISOString() };
}

export async function deleteScenario(startupId: string, id: string): Promise<boolean> {
  await ensureEquityTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`UPDATE "equity_scenarios" SET "deleted_at" = now() WHERE "id" = ${id} AND "startup_id" = ${startupId} AND "kind" = 'round' AND "deleted_at" IS NULL RETURNING "id"`),
  );
  return rows.length > 0;
}

type StartupRow = typeof schema.startups.$inferSelect;
type InstrumentRow = typeof schema.instruments.$inferSelect;

const POOL_HOLDER = "ESOP Pool (Unallocated)";

/** Finds the pool for a scheme (series), else any pool, else creates one inside the transaction. */
async function poolFor(tx: Awaited<ReturnType<typeof getDb>>, startup: StartupRow, series: string): Promise<{ pool: InstrumentRow; created: boolean }> {
  const pools = await tx
    .select()
    .from(schema.instruments)
    .where(and(eq(schema.instruments.startupId, startup.id), eq(schema.instruments.kind, "esop_pool")));
  const match = pools.find((p) => p.series === series) ?? pools[0];
  if (match) return { pool: match, created: false };
  const [pool] = await tx
    .insert(schema.instruments)
    .values({ id: crypto.randomUUID(), startupId: startup.id, holder: POOL_HOLDER, holderType: "pool", kind: "esop_pool", series, shares: 0, vestedShares: 0, issueDate: todayIso() })
    .returning();
  return { pool: pool!, created: true };
}

export interface LeaverApplied {
  holder: string;
  lapsed: number;
  remaining: number;
  exerciseBy: string | null;
  poolSeries: string;
}

export async function applyLeaver(startup: StartupRow, a: Extract<EquityAction, { action: "leaver" }>): Promise<LeaverApplied | { error: string; status: number }> {
  const db = await getDb();
  return db.transaction(async (txRaw) => {
    const tx = txRaw as unknown as typeof db;
    const [grant] = await tx
      .select()
      .from(schema.instruments)
      .where(and(eq(schema.instruments.id, a.instrumentId), eq(schema.instruments.startupId, startup.id)))
      .limit(1)
      // Lock the grant: a second lapse sent at the same time waits and then sees the reduced grant.
      .for("update");
    if (!grant) return { error: "That grant isn't on this cap table", status: 404 };
    if (grant.kind !== "esop_grant") return { error: "Only option grants can be lapsed here", status: 400 };
    if (a.exercised > grant.shares) return { error: "Exercised options cannot exceed the grant", status: 400 };
    const out = leaverOutcome({
      granted: grant.shares,
      vestedAtLeaving: a.vestedAtLeaving,
      exercised: a.exercised,
      leavingDate: a.leavingDate,
      type: a.type,
      exerciseWindowMonths: a.exerciseWindowMonths,
      badLeaverForfeitsVested: a.badLeaverForfeitsVested,
    });
    const lapsed = out.returnToPoolNow;
    if (lapsed <= 0) return { error: "Nothing lapses for this leaver, so the cap table doesn't change", status: 400 };
    await ensureLedger(tx, startup);
    const remaining = grant.shares - lapsed;
    // Vested options the person keeps stay vested; everything that lapsed was unvested or forfeited.
    const vestedAfter = Math.min(remaining, a.type === "death" || a.type === "incapacity" ? remaining : Math.min(grant.shares, a.vestedAtLeaving));
    await tx
      .update(schema.instruments)
      .set({ shares: remaining, vestedShares: Math.max(0, vestedAfter) })
      .where(and(eq(schema.instruments.id, grant.id), eq(schema.instruments.startupId, startup.id)));
    const { pool, created } = await poolFor(tx, startup, grant.series);
    await tx
      .update(schema.instruments)
      .set({ shares: sql`${schema.instruments.shares} + ${lapsed}` })
      .where(and(eq(schema.instruments.id, pool.id), eq(schema.instruments.startupId, startup.id)));
    const note = `${grant.holder} left on ${a.leavingDate} (${a.type} leaver)`;
    await recordEvents(tx, [
      {
        id: crypto.randomUUID(),
        startupId: startup.id,
        instrumentId: grant.id,
        eventType: "reduction",
        eventDate: a.leavingDate,
        kind: grant.kind,
        series: grant.series,
        holder: grant.holder,
        quantity: lapsed,
        pricePerUnit: grant.strikeInr,
        amountInr: 0,
        source: "manual",
        notes: `Options lapsed: ${note}`,
      },
      {
        id: crypto.randomUUID(),
        startupId: startup.id,
        instrumentId: pool.id,
        eventType: created ? "pool_created" : "increase",
        eventDate: a.leavingDate,
        kind: "esop_pool",
        series: pool.series,
        holder: pool.holder,
        quantity: lapsed,
        pricePerUnit: 0,
        amountInr: 0,
        source: "manual",
        notes: `Lapsed options returned to the pool: ${note}`,
      },
    ]);
    return { holder: grant.holder, lapsed, remaining, exerciseBy: out.exerciseBy, poolSeries: pool.series };
  });
}

export async function applyPoolTopUp(
  startup: StartupRow,
  a: Extract<EquityAction, { action: "pool_topup" }>,
  instruments: Instrument[],
): Promise<{ added: number; series: string } | { error: string; status: number }> {
  const { topUp } = poolTopUp(instruments, a.targetPct);
  if (topUp <= 0) return { error: "The pool already meets that target", status: 400 };
  const db = await getDb();
  return db.transaction(async (txRaw) => {
    const tx = txRaw as unknown as typeof db;
    await ensureLedger(tx, startup);
    const { pool, created } = await poolFor(tx, startup, a.series || "ESOP Plan");
    await tx
      .update(schema.instruments)
      .set({ shares: sql`${schema.instruments.shares} + ${topUp}` })
      .where(and(eq(schema.instruments.id, pool.id), eq(schema.instruments.startupId, startup.id)));
    await recordEvents(tx, [
      {
        id: crypto.randomUUID(),
        startupId: startup.id,
        instrumentId: pool.id,
        eventType: created ? "pool_created" : "increase",
        eventDate: todayIso(),
        kind: "esop_pool",
        series: pool.series,
        holder: pool.holder,
        quantity: topUp,
        pricePerUnit: 0,
        amountInr: 0,
        source: "manual",
        notes: `Pool topped up to ${a.targetPct}% of fully diluted (needs a special resolution of members)`,
      },
    ]);
    return { added: topUp, series: pool.series };
  });
}

/**
 * Share class terms (DVR votes, partly-paid calls, sweat equity), one live row per series, stored in
 * equity_scenarios with kind 'class_terms' so no extra table is needed.
 */
export async function listClassTerms(startupId: string): Promise<ClassTerms[]> {
  await ensureEquityTables();
  const db = await getDb();
  const rows = rowsOf(await db.execute(sql`SELECT "inputs" FROM "equity_scenarios" WHERE "startup_id" = ${startupId} AND "kind" = 'class_terms' AND "deleted_at" IS NULL ORDER BY "name"`));
  return rows.map((r) => (typeof r.inputs === "string" ? JSON.parse(r.inputs) : r.inputs) as ClassTerms);
}

export async function saveClassTerms(startupId: string, t: ClassTerms, actor: string): Promise<void> {
  await ensureEquityTables();
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.execute(sql`UPDATE "equity_scenarios" SET "deleted_at" = now() WHERE "startup_id" = ${startupId} AND "kind" = 'class_terms' AND "name" = ${t.series} AND "deleted_at" IS NULL`);
    const id = `cls_${crypto.randomBytes(6).toString("hex")}`;
    await tx.execute(sql`INSERT INTO "equity_scenarios" ("id", "startup_id", "kind", "name", "inputs", "created_by") VALUES (${id}, ${startupId}, 'class_terms', ${t.series}, ${JSON.stringify(t)}::jsonb, ${actor})`);
  });
}
