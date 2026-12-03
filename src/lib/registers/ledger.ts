import crypto from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { schema, type Db } from "@/db";
import { decryptOptionalField, encryptOptionalField } from "@/lib/security/crypto";

/**
 * The securities ledger: one row per allotment, grant, transfer or cancellation. The cap table (`instruments`)
 * is the current position; this ledger is how the company got there, and every statutory register and filing
 * pack is derived from it. Writes happen next to the instrument change that caused them, so the registers
 * update themselves.
 */

export type LedgerEventType =
  | "allotment"
  | "grant"
  | "pool_created"
  | "transfer_in"
  | "transfer_out"
  | "increase"
  | "reduction"
  | "cancellation"
  | "opening_balance";

export type InstrumentRow = typeof schema.instruments.$inferSelect;
export type StartupRow = typeof schema.startups.$inferSelect;
export type LedgerRow = typeof schema.securitiesEvents.$inferSelect;
export type StakeholderRow = typeof schema.stakeholders.$inferSelect;
type LedgerInsert = typeof schema.securitiesEvents.$inferInsert;

export const todayIso = () => new Date().toISOString().slice(0, 10);

function openingType(kind: string): LedgerEventType {
  if (kind === "esop_pool") return "pool_created";
  if (kind === "esop_grant" || kind === "phantom" || kind === "sar") return "grant";
  return "allotment";
}

function unitPrice(i: Pick<InstrumentRow, "kind" | "shares" | "investedInr" | "strikeInr">): number {
  if (i.kind === "esop_grant" || i.kind === "phantom" || i.kind === "sar") return i.strikeInr;
  return i.shares > 0 ? Math.round((i.investedInr / i.shares) * 10000) / 10000 : 0;
}

/** The event that brings a new instrument into existence (allotment, grant or pool creation). */
export function creationEvent(
  i: InstrumentRow,
  source: "manual" | "import" | "backfill" | "transfer" | "seed",
  opts: { batchId?: string | null; fallbackDate?: string } = {},
): LedgerInsert {
  return {
    id: crypto.randomUUID(),
    startupId: i.startupId,
    instrumentId: i.id,
    eventType: source === "backfill" ? "opening_balance" : openingType(i.kind),
    eventDate: i.issueDate || opts.fallbackDate || todayIso(),
    kind: i.kind,
    series: i.series,
    holder: i.holder,
    quantity: i.shares,
    pricePerUnit: unitPrice(i),
    amountInr: i.investedInr,
    source,
    batchId: opts.batchId ?? null,
  };
}

/** Events that explain an edit: a change in share count becomes an increase or reduction on today's date. */
export function editEvents(before: InstrumentRow, after: InstrumentRow): LedgerInsert[] {
  const events: LedgerInsert[] = [];
  const delta = after.shares - before.shares;
  const identityChanged = before.holder !== after.holder || before.kind !== after.kind || before.series !== after.series;
  if (identityChanged) {
    events.push({
      ...creationEvent(before, "manual"),
      eventType: "cancellation",
      eventDate: todayIso(),
      notes: `Record corrected to ${after.holder} · ${after.series}`,
    });
    events.push({ ...creationEvent(after, "manual"), eventDate: after.issueDate || todayIso() });
    return events;
  }
  if (Math.abs(delta) > 1e-9) {
    const amountDelta = after.investedInr - before.investedInr;
    events.push({
      id: crypto.randomUUID(),
      startupId: after.startupId,
      instrumentId: after.id,
      eventType: delta > 0 ? (after.kind === "esop_grant" || after.kind === "phantom" || after.kind === "esop_pool" ? "increase" : "allotment") : "reduction",
      eventDate: todayIso(),
      kind: after.kind,
      series: after.series,
      holder: after.holder,
      quantity: Math.abs(delta),
      pricePerUnit: delta > 0 && amountDelta > 0 ? Math.round((amountDelta / delta) * 10000) / 10000 : unitPrice(after),
      amountInr: Math.abs(amountDelta),
      source: "manual",
    });
  }
  return events;
}

export function cancellationEvent(i: InstrumentRow, notes?: string): LedgerInsert {
  return {
    ...creationEvent(i, "manual"),
    instrumentId: null,
    eventType: "cancellation",
    eventDate: todayIso(),
    notes: notes ?? "Removed from the cap table",
  };
}

export async function recordEvents(db: Db, events: LedgerInsert[]) {
  if (events.length === 0) return;
  for (let i = 0; i < events.length; i += 500) await db.insert(schema.securitiesEvents).values(events.slice(i, i + 500));
}

/**
 * Companies created before the ledger existed have instruments with no history. Give each of them an opening
 * balance dated at its issue date (or incorporation), once, so registers have a complete starting point.
 */
export async function ensureLedger(db: Db, startup: StartupRow): Promise<number> {
  const missing = await db
    .select({ inst: schema.instruments })
    .from(schema.instruments)
    .leftJoin(schema.securitiesEvents, eq(schema.securitiesEvents.instrumentId, schema.instruments.id))
    .where(and(eq(schema.instruments.startupId, startup.id), isNull(schema.securitiesEvents.id)));
  if (missing.length === 0) return 0;
  const fallbackDate = `${startup.incorporationYear}-04-01`;
  await recordEvents(
    db,
    missing.map(({ inst }) => creationEvent(inst, "backfill", { fallbackDate })),
  );
  return missing.length;
}

export interface StakeholderProfileInput {
  name: string;
  holderType?: string | null;
  category?: string | null;
  email?: string | null;
  pan?: string | null;
  address?: string | null;
  nationality?: string | null;
  residentStatus?: string | null;
  fatherOrSpouseName?: string | null;
  occupation?: string | null;
  folio?: string | null;
}

/** Insert or enrich stakeholder profiles; blank incoming values never wipe details already on file. */
export async function upsertStakeholders(db: Db, startupId: string, profiles: StakeholderProfileInput[]) {
  const byName = new Map<string, StakeholderProfileInput>();
  for (const p of profiles) {
    const prev = byName.get(p.name);
    byName.set(p.name, prev ? mergeProfile(prev, p) : p);
  }
  const values = [...byName.values()].map((p) => ({
    startupId,
    name: p.name,
    holderType: p.holderType ?? "investor",
    category: p.category ?? "individual",
    email: p.email || null,
    pan: sealPii(p.pan, startupId, p.name, "pan"),
    address: sealPii(p.address, startupId, p.name, "address"),
    nationality: p.nationality || null,
    residentStatus: p.residentStatus && p.residentStatus !== "unknown" ? p.residentStatus : "unknown",
    fatherOrSpouseName: p.fatherOrSpouseName || null,
    occupation: p.occupation || null,
    folio: p.folio || null,
  }));
  if (values.length === 0) return;
  const t = schema.stakeholders;
  for (let i = 0; i < values.length; i += 500) {
    await db
      .insert(t)
      .values(values.slice(i, i + 500))
      .onConflictDoUpdate({
        target: [t.startupId, t.name],
        set: {
          email: sql`coalesce(excluded.email, ${t.email})`,
          pan: sql`coalesce(excluded.pan, ${t.pan})`,
          address: sql`coalesce(excluded.address, ${t.address})`,
          nationality: sql`coalesce(excluded.nationality, ${t.nationality})`,
          residentStatus: sql`case when excluded.resident_status = 'unknown' then ${t.residentStatus} else excluded.resident_status end`,
          fatherOrSpouseName: sql`coalesce(excluded.father_or_spouse_name, ${t.fatherOrSpouseName})`,
          occupation: sql`coalesce(excluded.occupation, ${t.occupation})`,
          folio: sql`coalesce(excluded.folio, ${t.folio})`,
          updatedAt: sql`now()`,
        },
      });
  }
}

function mergeProfile(a: StakeholderProfileInput, b: StakeholderProfileInput): StakeholderProfileInput {
  const out: StakeholderProfileInput = { ...a };
  for (const [k, v] of Object.entries(b) as [keyof StakeholderProfileInput, string | null | undefined][]) {
    if (v && (!out[k] || out[k] === "unknown")) (out as unknown as Record<string, unknown>)[k] = v;
  }
  return out;
}

export async function loadLedger(db: Db, startupId: string) {
  return db.select().from(schema.securitiesEvents).where(eq(schema.securitiesEvents.startupId, startupId));
}

/** PAN and address are personal data (DPDP Act); they are sealed per company with AES-256-GCM like other notes. */
export function sealPii(value: string | null | undefined, startupId: string, name: string, field: "pan" | "address") {
  return encryptOptionalField(value || null, startupId, `stakeholder:${name}:${field}`);
}

export function openStakeholder(row: StakeholderRow): StakeholderRow {
  return {
    ...row,
    pan: decryptOptionalField(row.pan, row.startupId, `stakeholder:${row.name}:pan`),
    address: decryptOptionalField(row.address, row.startupId, `stakeholder:${row.name}:address`),
  };
}

export async function loadStakeholders(db: Db, startupId: string) {
  const rows = await db.select().from(schema.stakeholders).where(eq(schema.stakeholders.startupId, startupId));
  return rows.map(openStakeholder);
}

export async function deleteLedgerFor(db: Db, startupId: string, instrumentIds?: string[]) {
  if (instrumentIds && instrumentIds.length > 0) {
    await db.delete(schema.securitiesEvents).where(inArray(schema.securitiesEvents.instrumentId, instrumentIds));
    return;
  }
  await db.delete(schema.securitiesEvents).where(eq(schema.securitiesEvents.startupId, startupId));
}
