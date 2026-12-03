import { sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db";
import { canonicalPlanCode, type PlanCode } from "./catalog";

/**
 * Billing persistence. Tables are created with idempotent DDL on first use (the
 * same pattern the app already used for billing) so billing ships without a
 * drizzle migration that would collide with migrations on other branches.
 */

export interface Executor {
  execute: (query: SQL) => Promise<unknown>;
}

export function rowsOf<T = Record<string, unknown>>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  if (result && typeof result === "object" && "rows" in result && Array.isArray((result as { rows: unknown }).rows)) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}

const ready = new WeakMap<object, Promise<void>>();

export function ensureBillingSchema(db: Db): Promise<void> {
  let p = ready.get(db);
  if (!p) {
    p = createSchema(db).catch((err) => {
      ready.delete(db);
      throw err;
    });
    ready.set(db, p);
  }
  return p;
}

async function createSchema(db: Executor) {
  const statements: SQL[] = [
    sql`CREATE TABLE IF NOT EXISTS "billing_orgs" (
      "org_id" text PRIMARY KEY,
      "legal_name" text NOT NULL DEFAULT '',
      "billing_email" text NOT NULL DEFAULT '',
      "gstin" text,
      "state_code" text,
      "address" text NOT NULL DEFAULT '',
      "trial_used" boolean NOT NULL DEFAULT false,
      "comp_plan" text,
      "comp_companies" integer,
      "comp_until" timestamptz,
      "comp_reason" text,
      "created_at" timestamptz NOT NULL DEFAULT now(),
      "updated_at" timestamptz NOT NULL DEFAULT now()
    )`,
    sql`CREATE TABLE IF NOT EXISTS "billing_subs" (
      "id" text PRIMARY KEY,
      "org_id" text NOT NULL,
      "plan_code" text NOT NULL,
      "companies" integer NOT NULL DEFAULT 1,
      "quantity" integer NOT NULL DEFAULT 1,
      "status" text NOT NULL,
      "change_kind" text NOT NULL DEFAULT 'new',
      "replaces_sub_id" text,
      "settled" boolean NOT NULL DEFAULT false,
      "rzp_subscription_id" text UNIQUE,
      "rzp_plan_id" text,
      "rzp_customer_id" text,
      "short_url" text,
      "trial_ends_at" timestamptz,
      "start_at" timestamptz,
      "current_start" timestamptz,
      "current_end" timestamptz,
      "cancel_at_period_end" boolean NOT NULL DEFAULT false,
      "past_due_since" timestamptz,
      "last_payment_id" text,
      "last_payment_paise" integer,
      "last_event_at" bigint NOT NULL DEFAULT 0,
      "created_by" text NOT NULL DEFAULT '',
      "created_at" timestamptz NOT NULL DEFAULT now(),
      "updated_at" timestamptz NOT NULL DEFAULT now(),
      "ended_at" timestamptz
    )`,
    sql`CREATE INDEX IF NOT EXISTS "billing_subs_org_idx" ON "billing_subs" ("org_id", "created_at")`,
    sql`CREATE TABLE IF NOT EXISTS "billing_documents" (
      "id" text PRIMARY KEY,
      "org_id" text NOT NULL,
      "kind" text NOT NULL,
      "number" text NOT NULL UNIQUE,
      "fy" text NOT NULL,
      "subscription_id" text,
      "related_document_id" text,
      "rzp_payment_id" text,
      "rzp_refund_id" text,
      "plan_code" text NOT NULL,
      "companies" integer NOT NULL DEFAULT 1,
      "description" text NOT NULL,
      "period_start" timestamptz,
      "period_end" timestamptz,
      "taxable_paise" integer NOT NULL,
      "cgst_paise" integer NOT NULL DEFAULT 0,
      "sgst_paise" integer NOT NULL DEFAULT 0,
      "igst_paise" integer NOT NULL DEFAULT 0,
      "total_paise" integer NOT NULL,
      "place_of_supply" text NOT NULL,
      "customer" jsonb NOT NULL,
      "supplier" jsonb NOT NULL,
      "status" text NOT NULL,
      "issued_at" timestamptz NOT NULL DEFAULT now()
    )`,
    sql`CREATE UNIQUE INDEX IF NOT EXISTS "billing_documents_payment_uq" ON "billing_documents" ("rzp_payment_id") WHERE "kind" = 'invoice'`,
    sql`CREATE UNIQUE INDEX IF NOT EXISTS "billing_documents_change_uq" ON "billing_documents" ("subscription_id") WHERE "kind" = 'credit_note'`,
    sql`CREATE INDEX IF NOT EXISTS "billing_documents_org_idx" ON "billing_documents" ("org_id", "issued_at")`,
    sql`CREATE TABLE IF NOT EXISTS "billing_counters" (
      "key" text PRIMARY KEY,
      "value" integer NOT NULL
    )`,
    sql`CREATE TABLE IF NOT EXISTS "billing_webhook_log" (
      "event_id" text PRIMARY KEY,
      "event_type" text NOT NULL,
      "rzp_subscription_id" text,
      "outcome" text NOT NULL DEFAULT 'processed',
      "received_at" timestamptz NOT NULL DEFAULT now()
    )`,
    sql`CREATE TABLE IF NOT EXISTS "billing_gateway_plans" (
      "key" text PRIMARY KEY,
      "rzp_plan_id" text NOT NULL,
      "created_at" timestamptz NOT NULL DEFAULT now()
    )`,
  ];
  for (const s of statements) await db.execute(s);
}

// ---------------------------------------------------------------------------
// Orgs

export interface BillingOrg {
  orgId: string;
  legalName: string;
  billingEmail: string;
  gstin: string | null;
  stateCode: string | null;
  address: string;
  trialUsed: boolean;
  compPlan: PlanCode | null;
  compCompanies: number | null;
  compUntil: Date | null;
  compReason: string | null;
}

function toDate(v: unknown): Date | null {
  if (v === null || v === undefined) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}

function mapOrg(r: Record<string, unknown>): BillingOrg {
  return {
    orgId: String(r.org_id),
    legalName: String(r.legal_name ?? ""),
    billingEmail: String(r.billing_email ?? ""),
    gstin: r.gstin ? String(r.gstin) : null,
    stateCode: r.state_code ? String(r.state_code) : null,
    address: String(r.address ?? ""),
    trialUsed: Boolean(r.trial_used),
    compPlan: r.comp_plan ? canonicalPlanCode(r.comp_plan) : null,
    compCompanies: r.comp_companies === null || r.comp_companies === undefined ? null : Number(r.comp_companies),
    compUntil: toDate(r.comp_until),
    compReason: r.comp_reason ? String(r.comp_reason) : null,
  };
}

export async function getOrg(db: Executor, orgId: string): Promise<BillingOrg | null> {
  const rows = rowsOf(await db.execute(sql`SELECT * FROM "billing_orgs" WHERE "org_id" = ${orgId} LIMIT 1`));
  return rows[0] ? mapOrg(rows[0]) : null;
}

export async function ensureOrg(db: Executor, orgId: string, defaults: { legalName?: string; billingEmail?: string } = {}) {
  await db.execute(sql`
    INSERT INTO "billing_orgs" ("org_id", "legal_name", "billing_email")
    VALUES (${orgId}, ${defaults.legalName ?? ""}, ${defaults.billingEmail ?? ""})
    ON CONFLICT ("org_id") DO NOTHING
  `);
  return (await getOrg(db, orgId))!;
}

export async function updateOrgProfile(
  db: Executor,
  orgId: string,
  p: { legalName: string; billingEmail: string; gstin: string | null; stateCode: string; address: string },
) {
  await db.execute(sql`
    UPDATE "billing_orgs" SET
      "legal_name" = ${p.legalName}, "billing_email" = ${p.billingEmail}, "gstin" = ${p.gstin},
      "state_code" = ${p.stateCode}, "address" = ${p.address}, "updated_at" = now()
    WHERE "org_id" = ${orgId}
  `);
}

/** Atomically consumes the org's one free trial. Returns false if it was already used. */
export async function claimTrial(db: Executor, orgId: string): Promise<boolean> {
  const rows = rowsOf(
    await db.execute(sql`
      UPDATE "billing_orgs" SET "trial_used" = true, "updated_at" = now()
      WHERE "org_id" = ${orgId} AND "trial_used" = false
      RETURNING "org_id"
    `),
  );
  return rows.length > 0;
}

export async function setComp(
  db: Executor,
  orgId: string,
  comp: { plan: PlanCode | null; companies: number | null; until: Date | null; reason: string | null },
) {
  await ensureOrg(db, orgId);
  await db.execute(sql`
    UPDATE "billing_orgs" SET "comp_plan" = ${comp.plan}, "comp_companies" = ${comp.companies},
      "comp_until" = ${comp.until ? comp.until.toISOString() : null}, "comp_reason" = ${comp.reason}, "updated_at" = now()
    WHERE "org_id" = ${orgId}
  `);
}

// ---------------------------------------------------------------------------
// Subscriptions

export type SubStatus =
  | "trialing"
  | "created"
  | "authenticated"
  | "active"
  | "past_due"
  | "halted"
  | "cancelled"
  | "completed"
  | "expired"
  | "abandoned";

export type ChangeKind = "new" | "upgrade" | "downgrade" | "renewal";

export interface SubRow {
  id: string;
  orgId: string;
  planCode: PlanCode;
  companies: number;
  quantity: number;
  status: SubStatus;
  changeKind: ChangeKind;
  replacesSubId: string | null;
  settled: boolean;
  rzpSubscriptionId: string | null;
  rzpPlanId: string | null;
  rzpCustomerId: string | null;
  shortUrl: string | null;
  trialEndsAt: Date | null;
  startAt: Date | null;
  currentStart: Date | null;
  currentEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  pastDueSince: Date | null;
  lastPaymentId: string | null;
  lastPaymentPaise: number | null;
  lastEventAt: number;
  createdBy: string;
  createdAt: Date;
  endedAt: Date | null;
}

function mapSub(r: Record<string, unknown>): SubRow {
  return {
    id: String(r.id),
    orgId: String(r.org_id),
    planCode: canonicalPlanCode(r.plan_code) as PlanCode,
    companies: Number(r.companies ?? 1),
    quantity: Number(r.quantity ?? 1),
    status: String(r.status) as SubStatus,
    changeKind: String(r.change_kind ?? "new") as ChangeKind,
    replacesSubId: r.replaces_sub_id ? String(r.replaces_sub_id) : null,
    settled: Boolean(r.settled),
    rzpSubscriptionId: r.rzp_subscription_id ? String(r.rzp_subscription_id) : null,
    rzpPlanId: r.rzp_plan_id ? String(r.rzp_plan_id) : null,
    rzpCustomerId: r.rzp_customer_id ? String(r.rzp_customer_id) : null,
    shortUrl: r.short_url ? String(r.short_url) : null,
    trialEndsAt: toDate(r.trial_ends_at),
    startAt: toDate(r.start_at),
    currentStart: toDate(r.current_start),
    currentEnd: toDate(r.current_end),
    cancelAtPeriodEnd: Boolean(r.cancel_at_period_end),
    pastDueSince: toDate(r.past_due_since),
    lastPaymentId: r.last_payment_id ? String(r.last_payment_id) : null,
    lastPaymentPaise: r.last_payment_paise === null || r.last_payment_paise === undefined ? null : Number(r.last_payment_paise),
    lastEventAt: Number(r.last_event_at ?? 0),
    createdBy: String(r.created_by ?? ""),
    createdAt: toDate(r.created_at) ?? new Date(0),
    endedAt: toDate(r.ended_at),
  };
}

export async function listSubs(db: Executor, orgId: string): Promise<SubRow[]> {
  return rowsOf(
    await db.execute(sql`SELECT * FROM "billing_subs" WHERE "org_id" = ${orgId} ORDER BY "created_at" DESC LIMIT 50`),
  ).map(mapSub);
}

export async function getSub(db: Executor, id: string): Promise<SubRow | null> {
  const rows = rowsOf(await db.execute(sql`SELECT * FROM "billing_subs" WHERE "id" = ${id} LIMIT 1`));
  return rows[0] ? mapSub(rows[0]) : null;
}

export async function getSubByGatewayId(db: Executor, rzpId: string, lock = false): Promise<SubRow | null> {
  const rows = rowsOf(
    await db.execute(
      lock
        ? sql`SELECT * FROM "billing_subs" WHERE "rzp_subscription_id" = ${rzpId} LIMIT 1 FOR UPDATE`
        : sql`SELECT * FROM "billing_subs" WHERE "rzp_subscription_id" = ${rzpId} LIMIT 1`,
    ),
  );
  return rows[0] ? mapSub(rows[0]) : null;
}

export async function insertSub(
  db: Executor,
  s: Pick<SubRow, "id" | "orgId" | "planCode" | "companies" | "quantity" | "status" | "changeKind" | "createdBy"> &
    Partial<Pick<SubRow, "replacesSubId" | "rzpSubscriptionId" | "rzpPlanId" | "shortUrl" | "trialEndsAt" | "startAt">>,
) {
  await db.execute(sql`
    INSERT INTO "billing_subs" (
      "id", "org_id", "plan_code", "companies", "quantity", "status", "change_kind", "replaces_sub_id",
      "rzp_subscription_id", "rzp_plan_id", "short_url", "trial_ends_at", "start_at", "created_by"
    ) VALUES (
      ${s.id}, ${s.orgId}, ${s.planCode}, ${s.companies}, ${s.quantity}, ${s.status}, ${s.changeKind},
      ${s.replacesSubId ?? null}, ${s.rzpSubscriptionId ?? null}, ${s.rzpPlanId ?? null}, ${s.shortUrl ?? null},
      ${s.trialEndsAt?.toISOString() ?? null}, ${s.startAt?.toISOString() ?? null}, ${s.createdBy}
    )
  `);
}

export interface SubPatch {
  status?: SubStatus;
  rzpCustomerId?: string | null;
  shortUrl?: string | null;
  currentStart?: Date | null;
  currentEnd?: Date | null;
  cancelAtPeriodEnd?: boolean;
  pastDueSince?: Date | null;
  lastPaymentId?: string | null;
  lastPaymentPaise?: number | null;
  lastEventAt?: number;
  endedAt?: Date | null;
  settled?: boolean;
}

export async function patchSub(db: Executor, id: string, p: SubPatch) {
  const sets: SQL[] = [sql`"updated_at" = now()`];
  const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
  if (p.status !== undefined) sets.push(sql`"status" = ${p.status}`);
  if (p.rzpCustomerId !== undefined) sets.push(sql`"rzp_customer_id" = ${p.rzpCustomerId}`);
  if (p.shortUrl !== undefined) sets.push(sql`"short_url" = ${p.shortUrl}`);
  if (p.currentStart !== undefined) sets.push(sql`"current_start" = ${iso(p.currentStart)}`);
  if (p.currentEnd !== undefined) sets.push(sql`"current_end" = ${iso(p.currentEnd)}`);
  if (p.cancelAtPeriodEnd !== undefined) sets.push(sql`"cancel_at_period_end" = ${p.cancelAtPeriodEnd}`);
  if (p.pastDueSince !== undefined) sets.push(sql`"past_due_since" = ${iso(p.pastDueSince)}`);
  if (p.lastPaymentId !== undefined) sets.push(sql`"last_payment_id" = ${p.lastPaymentId}`);
  if (p.lastPaymentPaise !== undefined) sets.push(sql`"last_payment_paise" = ${p.lastPaymentPaise}`);
  if (p.lastEventAt !== undefined) sets.push(sql`"last_event_at" = ${p.lastEventAt}`);
  if (p.endedAt !== undefined) sets.push(sql`"ended_at" = ${iso(p.endedAt)}`);
  if (p.settled !== undefined) sets.push(sql`"settled" = ${p.settled}`);
  await db.execute(sql`UPDATE "billing_subs" SET ${sql.join(sets, sql`, `)} WHERE "id" = ${id}`);
}

/** Claims a plan change for settlement exactly once (at-most-once refunds). */
export async function claimSettlement(db: Executor, id: string): Promise<boolean> {
  const rows = rowsOf(
    await db.execute(sql`
      UPDATE "billing_subs" SET "settled" = true, "updated_at" = now()
      WHERE "id" = ${id} AND "settled" = false
      RETURNING "id"
    `),
  );
  return rows.length > 0;
}

// ---------------------------------------------------------------------------
// Tax documents (invoices and credit notes)

export interface PartySnapshot {
  name: string;
  gstin: string | null;
  stateCode: string | null;
  address: string;
  email?: string;
  /** Supplier only: Companies Act 2013 s.12(3)(c) asks for the CIN on invoices. */
  cin?: string;
}

export interface BillingDocument {
  id: string;
  orgId: string;
  kind: "invoice" | "credit_note";
  number: string;
  fy: string;
  subscriptionId: string | null;
  relatedDocumentId: string | null;
  rzpPaymentId: string | null;
  rzpRefundId: string | null;
  planCode: PlanCode;
  companies: number;
  description: string;
  periodStart: Date | null;
  periodEnd: Date | null;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
  placeOfSupply: string;
  customer: PartySnapshot;
  supplier: PartySnapshot & { sac: string; registered: boolean };
  status: "paid" | "refund_pending" | "refunded" | "refund_failed";
  issuedAt: Date;
}

function parseJson<T>(v: unknown): T {
  return (typeof v === "string" ? JSON.parse(v) : v) as T;
}

function mapDoc(r: Record<string, unknown>): BillingDocument {
  return {
    id: String(r.id),
    orgId: String(r.org_id),
    kind: r.kind === "credit_note" ? "credit_note" : "invoice",
    number: String(r.number),
    fy: String(r.fy),
    subscriptionId: r.subscription_id ? String(r.subscription_id) : null,
    relatedDocumentId: r.related_document_id ? String(r.related_document_id) : null,
    rzpPaymentId: r.rzp_payment_id ? String(r.rzp_payment_id) : null,
    rzpRefundId: r.rzp_refund_id ? String(r.rzp_refund_id) : null,
    planCode: canonicalPlanCode(r.plan_code) as PlanCode,
    companies: Number(r.companies ?? 1),
    description: String(r.description),
    periodStart: toDate(r.period_start),
    periodEnd: toDate(r.period_end),
    taxablePaise: Number(r.taxable_paise),
    cgstPaise: Number(r.cgst_paise),
    sgstPaise: Number(r.sgst_paise),
    igstPaise: Number(r.igst_paise),
    totalPaise: Number(r.total_paise),
    placeOfSupply: String(r.place_of_supply),
    customer: parseJson(r.customer),
    supplier: parseJson(r.supplier),
    status: String(r.status) as BillingDocument["status"],
    issuedAt: toDate(r.issued_at) ?? new Date(0),
  };
}

/** Next consecutive number for a document series in a financial year. Must run inside a transaction. */
export async function nextSequence(db: Executor, key: string): Promise<number> {
  const rows = rowsOf<{ value: number }>(
    await db.execute(sql`
      INSERT INTO "billing_counters" ("key", "value") VALUES (${key}, 1)
      ON CONFLICT ("key") DO UPDATE SET "value" = "billing_counters"."value" + 1
      RETURNING "value"
    `),
  );
  return Number(rows[0]!.value);
}

export async function insertDocument(db: Executor, d: BillingDocument) {
  await db.execute(sql`
    INSERT INTO "billing_documents" (
      "id", "org_id", "kind", "number", "fy", "subscription_id", "related_document_id", "rzp_payment_id",
      "rzp_refund_id", "plan_code", "companies", "description", "period_start", "period_end",
      "taxable_paise", "cgst_paise", "sgst_paise", "igst_paise", "total_paise", "place_of_supply",
      "customer", "supplier", "status", "issued_at"
    ) VALUES (
      ${d.id}, ${d.orgId}, ${d.kind}, ${d.number}, ${d.fy}, ${d.subscriptionId}, ${d.relatedDocumentId},
      ${d.rzpPaymentId}, ${d.rzpRefundId}, ${d.planCode}, ${d.companies}, ${d.description},
      ${d.periodStart?.toISOString() ?? null}, ${d.periodEnd?.toISOString() ?? null},
      ${d.taxablePaise}, ${d.cgstPaise}, ${d.sgstPaise}, ${d.igstPaise}, ${d.totalPaise}, ${d.placeOfSupply},
      ${JSON.stringify(d.customer)}::jsonb, ${JSON.stringify(d.supplier)}::jsonb, ${d.status}, ${d.issuedAt.toISOString()}
    )
  `);
}

export async function updateDocumentRefund(db: Executor, id: string, status: BillingDocument["status"], refundId: string | null) {
  await db.execute(sql`
    UPDATE "billing_documents" SET "status" = ${status}, "rzp_refund_id" = COALESCE(${refundId}, "rzp_refund_id")
    WHERE "id" = ${id}
  `);
}

export async function getDocumentByPayment(db: Executor, paymentId: string): Promise<BillingDocument | null> {
  const rows = rowsOf(
    await db.execute(sql`SELECT * FROM "billing_documents" WHERE "rzp_payment_id" = ${paymentId} AND "kind" = 'invoice' LIMIT 1`),
  );
  return rows[0] ? mapDoc(rows[0]) : null;
}

export async function getDocumentByRefund(db: Executor, refundId: string): Promise<BillingDocument | null> {
  const rows = rowsOf(await db.execute(sql`SELECT * FROM "billing_documents" WHERE "rzp_refund_id" = ${refundId} LIMIT 1`));
  return rows[0] ? mapDoc(rows[0]) : null;
}

export async function getDocument(db: Executor, orgId: string, id: string): Promise<BillingDocument | null> {
  const rows = rowsOf(
    await db.execute(sql`SELECT * FROM "billing_documents" WHERE "id" = ${id} AND "org_id" = ${orgId} LIMIT 1`),
  );
  return rows[0] ? mapDoc(rows[0]) : null;
}

export async function listDocuments(db: Executor, orgId: string): Promise<BillingDocument[]> {
  return rowsOf(
    await db.execute(sql`SELECT * FROM "billing_documents" WHERE "org_id" = ${orgId} ORDER BY "issued_at" DESC LIMIT 100`),
  ).map(mapDoc);
}

// ---------------------------------------------------------------------------
// Webhook log and gateway plan cache

/** Records a webhook event id. Returns false if the event was already processed. */
export async function claimWebhookEvent(db: Executor, eventId: string, eventType: string, rzpSubId: string | null) {
  const rows = rowsOf(
    await db.execute(sql`
      INSERT INTO "billing_webhook_log" ("event_id", "event_type", "rzp_subscription_id")
      VALUES (${eventId}, ${eventType}, ${rzpSubId})
      ON CONFLICT ("event_id") DO NOTHING
      RETURNING "event_id"
    `),
  );
  return rows.length > 0;
}

export async function setWebhookOutcome(db: Executor, eventId: string, outcome: string) {
  await db.execute(sql`UPDATE "billing_webhook_log" SET "outcome" = ${outcome} WHERE "event_id" = ${eventId}`);
}

export async function getGatewayPlan(db: Executor, key: string): Promise<string | null> {
  const rows = rowsOf<{ rzp_plan_id: string }>(
    await db.execute(sql`SELECT "rzp_plan_id" FROM "billing_gateway_plans" WHERE "key" = ${key} LIMIT 1`),
  );
  return rows[0]?.rzp_plan_id ?? null;
}

export async function saveGatewayPlan(db: Executor, key: string, planId: string): Promise<string> {
  await db.execute(sql`
    INSERT INTO "billing_gateway_plans" ("key", "rzp_plan_id") VALUES (${key}, ${planId})
    ON CONFLICT ("key") DO NOTHING
  `);
  return (await getGatewayPlan(db, key)) ?? planId;
}

/**
 * Runs `fn` in a transaction when the driver supports one. Neon's HTTP driver (used on
 * Cloudflare Workers) has no interactive transactions, so there `fn` runs statement by
 * statement. Billing stays correct without one because every step that must happen once
 * is guarded by a unique index or an atomic UPDATE ... RETURNING claim.
 */
export async function withTx<T>(db: Db, fn: (tx: Db) => Promise<T>): Promise<T> {
  let started = false;
  try {
    return await db.transaction(async (tx) => {
      started = true;
      return fn(tx as unknown as Db);
    });
  } catch (err) {
    if (!started && err instanceof Error && /no transactions support/i.test(err.message)) return fn(db);
    throw err;
  }
}
