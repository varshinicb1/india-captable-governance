import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { DEFAULT_SETTINGS, type DigestMode, type Frequency } from "./automations";
import { rowsOf } from "./store";

/**
 * Storage for the firm automations (tables created lazily, firm_auto_ / firm_fees prefix). Every read and
 * write takes the firm id and filters on it. Client ids are checked against the firm by the caller
 * (startupsInFirm) before they are stored.
 */

let ready: Promise<void> | null = null;

export function ensureAutomationTables(): Promise<void> {
  ready ??= (async () => {
    const db = await getDb();
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "firm_auto_settings" (
        "firm_id" uuid PRIMARY KEY,
        "chase_enabled" boolean NOT NULL DEFAULT false,
        "chase_every_days" integer NOT NULL DEFAULT 3,
        "max_chases" integer NOT NULL DEFAULT 5,
        "escalate_after_days" integer NOT NULL DEFAULT 7,
        "digest" text NOT NULL DEFAULT 'off',
        "fee_reminders" boolean NOT NULL DEFAULT true,
        "last_run_on" text,
        "updated_by" text NOT NULL DEFAULT '',
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "firm_auto_rules" (
        "id" text PRIMARY KEY,
        "firm_id" uuid NOT NULL,
        "title" text NOT NULL,
        "details" text NOT NULL DEFAULT '',
        "frequency" text NOT NULL,
        "day_of_month" integer NOT NULL,
        "month" integer NOT NULL DEFAULT 1,
        "due_in_days" integer NOT NULL,
        "all_clients" boolean NOT NULL DEFAULT true,
        "startup_ids" text NOT NULL DEFAULT '',
        "active" boolean NOT NULL DEFAULT true,
        "last_period" text,
        "last_sent_at" timestamptz,
        "last_sent_count" integer NOT NULL DEFAULT 0,
        "created_by" text NOT NULL DEFAULT '',
        "created_by_id" uuid,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "firm_auto_rules_firm_idx" ON "firm_auto_rules" ("firm_id")`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "firm_fees" (
        "id" text PRIMARY KEY,
        "firm_id" uuid NOT NULL,
        "startup_id" uuid NOT NULL,
        "description" text NOT NULL,
        "amount_paise" bigint NOT NULL,
        "due_date" text NOT NULL,
        "status" text NOT NULL DEFAULT 'unpaid',
        "pay_note" text NOT NULL DEFAULT '',
        "paid_on" text,
        "reminders_sent" integer NOT NULL DEFAULT 0,
        "created_by" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now()
      )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "firm_fees_firm_idx" ON "firm_fees" ("firm_id", "status")`);
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

const str = (v: unknown) => (v == null ? "" : String(v));
const iso = (v: unknown) => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));
const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;

// ---------- Settings ----------

export interface AutomationSettings {
  chaseEnabled: boolean;
  chaseEveryDays: number;
  maxChases: number;
  escalateAfterDays: number;
  digest: DigestMode;
  feeReminders: boolean;
  lastRunOn: string | null;
}

export async function getSettings(firmId: string): Promise<AutomationSettings> {
  await ensureAutomationTables();
  const db = await getDb();
  const r = rowsOf(await db.execute(sql`SELECT * FROM "firm_auto_settings" WHERE "firm_id" = ${firmId}::uuid`))[0];
  if (!r) return { ...DEFAULT_SETTINGS, lastRunOn: null };
  const digest = str(r.digest);
  return {
    chaseEnabled: r.chase_enabled === true,
    chaseEveryDays: Number(r.chase_every_days),
    maxChases: Number(r.max_chases),
    escalateAfterDays: Number(r.escalate_after_days),
    digest: digest === "daily" || digest === "weekly" ? digest : "off",
    feeReminders: r.fee_reminders !== false,
    lastRunOn: r.last_run_on == null ? null : str(r.last_run_on),
  };
}

/** Makes sure the firm has a settings row, so the daily job picks it up. */
export async function touchSettings(firmId: string): Promise<void> {
  await ensureAutomationTables();
  const db = await getDb();
  await db.execute(sql`INSERT INTO "firm_auto_settings" ("firm_id") VALUES (${firmId}::uuid) ON CONFLICT ("firm_id") DO NOTHING`);
}

export async function saveSettings(firmId: string, s: Omit<AutomationSettings, "lastRunOn">, by: string): Promise<void> {
  await ensureAutomationTables();
  const db = await getDb();
  await db.execute(sql`
    INSERT INTO "firm_auto_settings" ("firm_id", "chase_enabled", "chase_every_days", "max_chases", "escalate_after_days", "digest", "fee_reminders", "updated_by", "updated_at")
    VALUES (${firmId}::uuid, ${s.chaseEnabled}, ${s.chaseEveryDays}, ${s.maxChases}, ${s.escalateAfterDays}, ${s.digest}, ${s.feeReminders}, ${by}, now())
    ON CONFLICT ("firm_id") DO UPDATE SET
      "chase_enabled" = EXCLUDED."chase_enabled", "chase_every_days" = EXCLUDED."chase_every_days", "max_chases" = EXCLUDED."max_chases",
      "escalate_after_days" = EXCLUDED."escalate_after_days", "digest" = EXCLUDED."digest", "fee_reminders" = EXCLUDED."fee_reminders",
      "updated_by" = EXCLUDED."updated_by", "updated_at" = now()`);
}

/**
 * Takes up to `limit` firms whose automations haven't run today and marks them as run, atomically, so two
 * overlapping cron calls never process the same firm twice in a day.
 */
export async function claimFirmsForRun(today: string, limit: number): Promise<string[]> {
  await ensureAutomationTables();
  const db = await getDb();
  const candidates = rowsOf(
    await db.execute(sql`
      SELECT "firm_id" FROM "firm_auto_settings" WHERE "last_run_on" IS NULL OR "last_run_on" < ${today}
      ORDER BY "last_run_on" ASC NULLS FIRST LIMIT ${limit}`),
  ).map((r) => str(r.firm_id));
  const claimed: string[] = [];
  for (const id of candidates) {
    const got = rowsOf(
      await db.execute(sql`
        UPDATE "firm_auto_settings" SET "last_run_on" = ${today}
        WHERE "firm_id" = ${id}::uuid AND ("last_run_on" IS NULL OR "last_run_on" < ${today}) RETURNING "firm_id"`),
    );
    if (got.length) claimed.push(id);
  }
  return claimed;
}

// ---------- Recurring request rules ----------

export interface AutoRule {
  id: string;
  title: string;
  details: string;
  frequency: Frequency;
  dayOfMonth: number;
  month: number;
  dueInDays: number;
  allClients: boolean;
  startupIds: string[];
  active: boolean;
  lastPeriod: string | null;
  lastSentAt: string | null;
  lastSentCount: number;
  createdBy: string;
  createdById: string | null;
}

function toRule(r: Record<string, unknown>): AutoRule {
  const f = str(r.frequency);
  return {
    id: str(r.id),
    title: str(r.title),
    details: str(r.details),
    frequency: f === "quarterly" || f === "yearly" ? f : "monthly",
    dayOfMonth: Number(r.day_of_month),
    month: Number(r.month),
    dueInDays: Number(r.due_in_days),
    allClients: r.all_clients !== false,
    startupIds: str(r.startup_ids).split(",").filter(Boolean),
    active: r.active !== false,
    lastPeriod: r.last_period == null ? null : str(r.last_period),
    lastSentAt: iso(r.last_sent_at),
    lastSentCount: Number(r.last_sent_count ?? 0),
    createdBy: str(r.created_by),
    createdById: r.created_by_id == null ? null : str(r.created_by_id),
  };
}

export async function listRules(firmId: string): Promise<AutoRule[]> {
  await ensureAutomationTables();
  const db = await getDb();
  return rowsOf(await db.execute(sql`SELECT * FROM "firm_auto_rules" WHERE "firm_id" = ${firmId}::uuid ORDER BY "created_at" ASC LIMIT 200`)).map(toRule);
}

export async function getRule(firmId: string, id: string): Promise<AutoRule | null> {
  await ensureAutomationTables();
  const db = await getDb();
  const r = rowsOf(await db.execute(sql`SELECT * FROM "firm_auto_rules" WHERE "id" = ${id} AND "firm_id" = ${firmId}::uuid`))[0];
  return r ? toRule(r) : null;
}

export interface RuleInput {
  title: string;
  details: string;
  frequency: Frequency;
  dayOfMonth: number;
  month: number;
  dueInDays: number;
  allClients: boolean;
  startupIds: string[];
  active: boolean;
}

export async function createRule(firmId: string, input: RuleInput, lastPeriod: string | null, by: { actor: string; userId: string }): Promise<AutoRule> {
  await ensureAutomationTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      INSERT INTO "firm_auto_rules" ("id", "firm_id", "title", "details", "frequency", "day_of_month", "month", "due_in_days", "all_clients", "startup_ids", "active", "last_period", "created_by", "created_by_id")
      VALUES (${newId("rule")}, ${firmId}::uuid, ${input.title}, ${input.details}, ${input.frequency}, ${input.dayOfMonth}, ${input.month}, ${input.dueInDays},
        ${input.allClients}, ${input.allClients ? "" : input.startupIds.join(",")}, ${input.active}, ${lastPeriod}, ${by.actor}, ${by.userId}::uuid)
      RETURNING *`),
  );
  await touchSettings(firmId);
  return toRule(rows[0]!);
}

export async function updateRule(firmId: string, id: string, input: RuleInput): Promise<AutoRule | null> {
  await ensureAutomationTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      UPDATE "firm_auto_rules" SET "title" = ${input.title}, "details" = ${input.details}, "frequency" = ${input.frequency},
        "day_of_month" = ${input.dayOfMonth}, "month" = ${input.month}, "due_in_days" = ${input.dueInDays}, "all_clients" = ${input.allClients},
        "startup_ids" = ${input.allClients ? "" : input.startupIds.join(",")}, "active" = ${input.active}
      WHERE "id" = ${id} AND "firm_id" = ${firmId}::uuid RETURNING *`),
  );
  return rows[0] ? toRule(rows[0]) : null;
}

export async function deleteRule(firmId: string, id: string): Promise<boolean> {
  await ensureAutomationTables();
  const db = await getDb();
  return rowsOf(await db.execute(sql`DELETE FROM "firm_auto_rules" WHERE "id" = ${id} AND "firm_id" = ${firmId}::uuid RETURNING "id"`)).length > 0;
}

/**
 * Records that a period went out. Conditional on the previous value, so two runs racing on the same rule
 * can't both send: only the one whose update lands creates requests.
 */
export async function markRuleSent(firmId: string, id: string, fromPeriod: string | null, toPeriod: string): Promise<boolean> {
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      UPDATE "firm_auto_rules" SET "last_period" = ${toPeriod}, "last_sent_at" = now()
      WHERE "id" = ${id} AND "firm_id" = ${firmId}::uuid AND "last_period" IS NOT DISTINCT FROM ${fromPeriod} RETURNING "id"`),
  );
  return rows.length > 0;
}

export async function setRuleSentCount(firmId: string, id: string, n: number): Promise<void> {
  const db = await getDb();
  await db.execute(sql`UPDATE "firm_auto_rules" SET "last_sent_count" = ${n} WHERE "id" = ${id} AND "firm_id" = ${firmId}::uuid`);
}

// ---------- Client fees ----------

export type FeeStatus = "unpaid" | "paid" | "written_off";

export interface ClientFee {
  id: string;
  startupId: string;
  description: string;
  amountPaise: number;
  dueDate: string;
  status: FeeStatus;
  payNote: string;
  paidOn: string | null;
  remindersSent: number;
  createdBy: string;
  createdAt: string | null;
}

function toFee(r: Record<string, unknown>): ClientFee {
  const s = str(r.status);
  return {
    id: str(r.id),
    startupId: str(r.startup_id),
    description: str(r.description),
    amountPaise: Number(r.amount_paise),
    dueDate: str(r.due_date),
    status: s === "paid" || s === "written_off" ? s : "unpaid",
    payNote: str(r.pay_note),
    paidOn: r.paid_on == null ? null : str(r.paid_on),
    remindersSent: Number(r.reminders_sent ?? 0),
    createdBy: str(r.created_by),
    createdAt: iso(r.created_at),
  };
}

export async function listFees(firmId: string): Promise<ClientFee[]> {
  await ensureAutomationTables();
  const db = await getDb();
  return rowsOf(
    await db.execute(sql`SELECT * FROM "firm_fees" WHERE "firm_id" = ${firmId}::uuid ORDER BY "due_date" DESC, "created_at" DESC LIMIT 2000`),
  ).map(toFee);
}

export async function listUnpaidFees(firmId: string): Promise<ClientFee[]> {
  await ensureAutomationTables();
  const db = await getDb();
  return rowsOf(
    await db.execute(sql`SELECT * FROM "firm_fees" WHERE "firm_id" = ${firmId}::uuid AND "status" = 'unpaid' ORDER BY "due_date" ASC LIMIT 500`),
  ).map(toFee);
}

export async function addFee(
  firmId: string,
  input: { startupId: string; description: string; amountPaise: number; dueDate: string; payNote: string },
  by: string,
): Promise<ClientFee> {
  await ensureAutomationTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      INSERT INTO "firm_fees" ("id", "firm_id", "startup_id", "description", "amount_paise", "due_date", "pay_note", "created_by")
      VALUES (${newId("fee")}, ${firmId}::uuid, ${input.startupId}::uuid, ${input.description}, ${input.amountPaise}, ${input.dueDate}, ${input.payNote}, ${by})
      RETURNING *`),
  );
  await touchSettings(firmId);
  return toFee(rows[0]!);
}

export async function getFee(firmId: string, id: string): Promise<ClientFee | null> {
  await ensureAutomationTables();
  const db = await getDb();
  const r = rowsOf(await db.execute(sql`SELECT * FROM "firm_fees" WHERE "id" = ${id} AND "firm_id" = ${firmId}::uuid`))[0];
  return r ? toFee(r) : null;
}

export async function setFeeStatus(firmId: string, id: string, status: FeeStatus, paidOn: string | null): Promise<ClientFee | null> {
  await ensureAutomationTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`
      UPDATE "firm_fees" SET "status" = ${status}, "paid_on" = ${status === "paid" ? paidOn : null}
      WHERE "id" = ${id} AND "firm_id" = ${firmId}::uuid RETURNING *`),
  );
  return rows[0] ? toFee(rows[0]) : null;
}

export async function deleteFee(firmId: string, id: string): Promise<boolean> {
  await ensureAutomationTables();
  const db = await getDb();
  return rowsOf(await db.execute(sql`DELETE FROM "firm_fees" WHERE "id" = ${id} AND "firm_id" = ${firmId}::uuid RETURNING "id"`)).length > 0;
}

export async function bumpFeeReminders(firmId: string, id: string): Promise<void> {
  const db = await getDb();
  await db.execute(sql`UPDATE "firm_fees" SET "reminders_sent" = "reminders_sent" + 1 WHERE "id" = ${id} AND "firm_id" = ${firmId}::uuid`);
}

/**
 * Open fees for one client company, for that company's own users. Only fees from the firm that manages
 * the company today (a company that moved firms doesn't see the old firm's fees).
 */
export async function listCompanyFees(startupId: string): Promise<Array<Pick<ClientFee, "id" | "description" | "amountPaise" | "dueDate" | "payNote">>> {
  await ensureAutomationTables();
  const db = await getDb();
  return rowsOf(
    await db.execute(sql`
      SELECT f.* FROM "firm_fees" f JOIN "startups" s ON s."id" = f."startup_id" AND s."firm_id" = f."firm_id"
      WHERE f."startup_id" = ${startupId}::uuid AND f."status" = 'unpaid' ORDER BY f."due_date" ASC LIMIT 50`),
  ).map((r) => {
    const f = toFee(r);
    return { id: f.id, description: f.description, amountPaise: f.amountPaise, dueDate: f.dueDate, payNote: f.payNote };
  });
}
