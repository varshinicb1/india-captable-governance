import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import type { AccessContext } from "@/lib/access/guard";
import { buildCapTable } from "@/lib/domain/captable";
import { listCapitalEntries } from "@/lib/capital/store";
import type { CapitalEntry } from "@/lib/capital/capital";
import { getInstruments, toDomain, type InstrumentRow, type StartupRow } from "@/lib/queries";
import {
  acceptanceState,
  buildHolderEquity,
  sharePrice,
  type AcceptanceState,
  type HolderEquity,
  type PortalGrant,
} from "./equity";

/**
 * Portal records (G3). Tables are created lazily with a `portal_` prefix, like capital_entries,
 * so this group never edits the shared Drizzle schema.
 *
 * Isolation rule: everything here takes the holder name from the server-side access context
 * (company_memberships.holder_name set by a company admin), never from the request.
 */
let ready: Promise<void> | null = null;

export function ensurePortalTables(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const db = await getDb();
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "portal_grant_acceptances" (
          "id" text PRIMARY KEY,
          "startup_id" uuid NOT NULL,
          "instrument_id" uuid NOT NULL,
          "holder" text NOT NULL,
          "user_id" uuid NOT NULL,
          "terms_hash" text NOT NULL,
          "terms" jsonb NOT NULL DEFAULT '{}'::jsonb,
          "typed_name" text NOT NULL,
          "ip_address" text,
          "user_agent" text,
          "accepted_at" timestamptz NOT NULL DEFAULT now()
        )
      `);
      await db.execute(
        sql`CREATE UNIQUE INDEX IF NOT EXISTS "portal_grant_acceptances_uq" ON "portal_grant_acceptances" ("startup_id", "instrument_id", "terms_hash")`,
      );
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

export const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

const sameHolder = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export interface AcceptanceRow {
  id: string;
  startupId: string;
  instrumentId: string;
  holder: string;
  userId: string;
  termsHash: string;
  terms: Record<string, unknown>;
  typedName: string;
  ipAddress: string | null;
  userAgent: string | null;
  acceptedAt: string;
}

function toAcceptance(r: Record<string, unknown>): AcceptanceRow {
  const at = r.accepted_at;
  return {
    id: String(r.id),
    startupId: String(r.startup_id),
    instrumentId: String(r.instrument_id),
    holder: String(r.holder),
    userId: String(r.user_id),
    termsHash: String(r.terms_hash),
    terms: (typeof r.terms === "string" ? JSON.parse(r.terms) : (r.terms ?? {})) as Record<string, unknown>,
    typedName: String(r.typed_name),
    ipAddress: r.ip_address ? String(r.ip_address) : null,
    userAgent: r.user_agent ? String(r.user_agent) : null,
    acceptedAt: at instanceof Date ? at.toISOString() : String(at),
  };
}

/** Every acceptance for one company (company admins only). */
export async function listCompanyAcceptances(startupId: string): Promise<AcceptanceRow[]> {
  await ensurePortalTables();
  const db = await getDb();
  const res = await db.execute(
    sql`SELECT * FROM "portal_grant_acceptances" WHERE "startup_id" = ${startupId} ORDER BY "accepted_at" DESC`,
  );
  return rowsOf(res).map(toAcceptance);
}

/** Acceptances for one holder at one company. */
export async function listHolderAcceptances(startupId: string, holder: string): Promise<AcceptanceRow[]> {
  return (await listCompanyAcceptances(startupId)).filter((a) => sameHolder(a.holder, holder));
}

export interface PortalCompanyView {
  startup: { slug: string; name: string; cin: string; stage: string; city: string };
  holder: string;
  role: string | null;
  equity: HolderEquity;
  totalFdShares: number;
  acceptance: Record<string, { state: AcceptanceState; acceptedAt: string | null; typedName: string | null; termsHash: string }>;
}

/** Latest FMV report (capital entries) and custom schedules / exercises for this holder only. */
function capitalFor(entries: CapitalEntry[], holder: string) {
  const vals = entries
    .filter((e) => e.kind === "valuation")
    .sort((a, b) => b.entryDate.localeCompare(a.entryDate));
  const latestVal = vals[0] && vals[0].kind === "valuation" ? vals[0] : null;
  const ordered = [...entries].sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
  const schedules = ordered.flatMap((e) =>
    e.kind === "vesting" && sameHolder(e.data.holder, holder)
      ? [
          {
            series: e.data.series,
            schedule: {
              startDate: e.entryDate,
              totalMonths: e.data.totalMonths,
              cliffMonths: e.data.cliffMonths,
              frequencyMonths: e.data.frequencyMonths,
            },
          },
        ]
      : [],
  );
  const exercises = entries.flatMap((e) =>
    e.kind === "exercise" && sameHolder(e.data.holder, holder) ? [{ series: e.data.series, options: e.data.options, date: e.entryDate, strikeInr: e.data.strikeInr, fmvInr: e.data.fmvInr }] : [],
  );
  return { latestVal, schedules, exercises };
}

/** Fingerprint hash for a grant, the value an acceptance is recorded against. */
export const grantHash = (g: Pick<PortalGrant, "fingerprint">) => sha256(g.fingerprint);

/**
 * The portal view of one company for the signed-in holder. Returns null when the membership has no
 * holder name, so a person with no linked holdings sees nothing rather than someone else's.
 */
export async function loadHolderView(ctx: Pick<AccessContext, "startup" | "holderName" | "companyRole">): Promise<PortalCompanyView | null> {
  const startup = ctx.startup as StartupRow | null;
  const holder = ctx.holderName?.trim();
  if (!startup || !holder) return null;
  const all = await getInstruments(startup.id);
  const mine = all.filter((i: InstrumentRow) => sameHolder(i.holder, holder));
  const totalFdShares = buildCapTable(all.map(toDomain)).totalFd;
  const today = new Date().toISOString().slice(0, 10);
  const { latestVal, schedules, exercises } = capitalFor(await listCapitalEntries(startup.id), holder);
  const price = sharePrice({
    latestFmvPerShareInr: latestVal?.kind === "valuation" ? latestVal.data.fmvPerShareInr : null,
    latestFmvDate: latestVal?.entryDate ?? null,
    latestValuationInr: startup.latestValuationInr,
    totalFdShares,
  });
  const equity = buildHolderEquity({
    instruments: mine.map((i) => ({
      id: i.id,
      kind: i.kind,
      series: i.series,
      shares: i.shares,
      vestedShares: i.vestedShares,
      strikeInr: i.strikeInr,
      investedInr: i.investedInr,
      issueDate: i.issueDate,
      conversionRatio: i.conversionRatio,
    })),
    schedules,
    exercises,
    price,
    totalFdShares,
    today,
  });
  const accepted = equity.grants.length > 0 ? await listHolderAcceptances(startup.id, holder) : [];
  const acceptance: PortalCompanyView["acceptance"] = {};
  for (const g of equity.grants) {
    const hash = grantHash(g);
    const state = acceptanceState({ id: g.id, fingerprintHash: hash }, accepted);
    const match = accepted.find((a) => a.instrumentId === g.id && a.termsHash === hash);
    acceptance[g.id] = { state, acceptedAt: match?.acceptedAt ?? null, typedName: match?.typedName ?? null, termsHash: hash };
  }
  return {
    startup: { slug: startup.slug, name: startup.name, cin: startup.cin, stage: startup.stage, city: startup.city },
    holder,
    role: ctx.companyRole ?? null,
    equity,
    totalFdShares,
    acceptance,
  };
}

/** Records a click-to-accept. Idempotent per grant + terms: a second click returns the first record. */
export async function recordAcceptance(input: {
  startupId: string;
  grant: PortalGrant;
  holder: string;
  userId: string;
  typedName: string;
  ipAddress: string | null;
  userAgent: string | null;
}): Promise<{ row: AcceptanceRow; created: boolean }> {
  await ensurePortalTables();
  const db = await getDb();
  const hash = grantHash(input.grant);
  const terms = {
    series: input.grant.series,
    granted: input.grant.granted,
    strikeInr: input.grant.strikeInr,
    grantDate: input.grant.grantDate,
    schedule: input.grant.schedule,
    fingerprint: input.grant.fingerprint,
  };
  const id = crypto.randomUUID();
  const res = await db.execute(sql`
    INSERT INTO "portal_grant_acceptances"
      ("id", "startup_id", "instrument_id", "holder", "user_id", "terms_hash", "terms", "typed_name", "ip_address", "user_agent")
    VALUES (${id}, ${input.startupId}, ${input.grant.id}, ${input.holder}, ${input.userId}, ${hash}, ${JSON.stringify(terms)}::jsonb,
            ${input.typedName}, ${input.ipAddress}, ${input.userAgent})
    ON CONFLICT ("startup_id", "instrument_id", "terms_hash") DO NOTHING
    RETURNING *
  `);
  const created = rowsOf(res)[0];
  if (created) return { row: toAcceptance(created), created: true };
  const existing = await db.execute(
    sql`SELECT * FROM "portal_grant_acceptances" WHERE "startup_id" = ${input.startupId} AND "instrument_id" = ${input.grant.id} AND "terms_hash" = ${hash} LIMIT 1`,
  );
  return { row: toAcceptance(rowsOf(existing)[0]!), created: false };
}

export interface CompanyGrantStatus {
  instrumentId: string;
  holder: string;
  series: string;
  granted: number;
  strikeInr: number;
  grantDate: string | null;
  state: AcceptanceState;
  acceptedAt: string | null;
  typedName: string | null;
  /** True when someone has portal access linked to this holder name. */
  hasPortalUser: boolean;
}

/** Acceptance status of every option grant in a company, for its admins. */
export async function companyGrantStatus(startup: StartupRow, linkedHolders: string[]): Promise<CompanyGrantStatus[]> {
  const all = await getInstruments(startup.id);
  const grants = all.filter((i) => i.kind === "esop_grant" && i.shares > 0);
  if (grants.length === 0) return [];
  const accepted = await listCompanyAcceptances(startup.id);
  const today = new Date().toISOString().slice(0, 10);
  const entries = await listCapitalEntries(startup.id);
  const linked = new Set(linkedHolders.map((h) => h.trim().toLowerCase()));
  const out: CompanyGrantStatus[] = [];
  for (const holder of [...new Set(grants.map((g) => g.holder))]) {
    const { schedules, exercises } = capitalFor(entries, holder);
    const eq = buildHolderEquity({
      instruments: grants.filter((g) => g.holder === holder),
      schedules,
      exercises,
      price: { perShareInr: 0, basis: "none", asOf: null },
      totalFdShares: 0,
      today,
    });
    for (const g of eq.grants) {
      const hash = grantHash(g);
      const mine = accepted.filter((a) => a.instrumentId === g.id);
      const match = mine.find((a) => a.termsHash === hash);
      out.push({
        instrumentId: g.id,
        holder,
        series: g.series,
        granted: g.granted,
        strikeInr: g.strikeInr,
        grantDate: g.grantDate,
        state: acceptanceState({ id: g.id, fingerprintHash: hash }, mine),
        acceptedAt: match?.acceptedAt ?? null,
        typedName: match?.typedName ?? null,
        hasPortalUser: linked.has(holder.trim().toLowerCase()),
      });
    }
  }
  return out.sort((a, b) => a.holder.localeCompare(b.holder));
}
