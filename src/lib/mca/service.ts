import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { consumeRateLimit } from "@/lib/security/throttle";
import { normaliseCin, parseCin, isLlpin, type CinInfo } from "@/lib/firm/cin";
import { ogdProvider } from "./providers/ogd";
import { sandboxProvider } from "./providers/sandbox";
import type { McaCompany, McaPart, McaProvider, McaSnapshot, McaSourceId } from "./types";

/**
 * One way to read a company from MCA, for every screen:
 *  - provider chain: free OGD first, then Sandbox if its paid key is set (MCA_PROVIDERS=sandbox,ogd reorders);
 *  - cache per firm (table mca_snapshots, keyed by firm + CIN + source), so one firm's lookups are never visible
 *    to another and a page reload costs nothing;
 *  - limits per firm and per person on calls that leave Stakethread;
 *  - graceful fallback: provider down -> last saved copy (marked stale) -> CIN decoded locally. Never invented.
 */

export const FRESH_MS = 7 * 86_400_000; // OGD is refreshed about monthly; a week-old copy is current enough.
export const FIRM_LIMIT = { calls: 120, windowMs: 3600_000 };
export const USER_LIMIT = { calls: 40, windowMs: 3600_000 };

export const PROVIDERS: Record<Exclude<McaSourceId, "paste">, McaProvider> = { ogd: ogdProvider, sandbox: sandboxProvider };

export function providerChain(): McaProvider[] {
  const order = (process.env.MCA_PROVIDERS?.trim() || "ogd,sandbox").split(",").map((s) => s.trim());
  return order.filter((id): id is keyof typeof PROVIDERS => id in PROVIDERS).map((id) => PROVIDERS[id]).filter((p) => p.configured());
}

export interface ProviderStatus {
  id: string;
  label: string;
  free: boolean;
  configured: boolean;
  covers: McaPart[];
}
export function providerStatus(): ProviderStatus[] {
  return Object.values(PROVIDERS).map((p) => ({ id: p.id, label: p.label, free: p.free, configured: p.configured(), covers: p.covers }));
}

let ready: Promise<void> | null = null;
export function ensureMcaTables(): Promise<void> {
  ready ??= (async () => {
    const db = await getDb();
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "mca_snapshots" (
        "firm_id" uuid NOT NULL,
        "cin" text NOT NULL,
        "provider" text NOT NULL,
        "data" jsonb NOT NULL,
        "as_of" text NOT NULL DEFAULT '',
        "covers" text NOT NULL DEFAULT '',
        "fetched_by" text NOT NULL DEFAULT '',
        "fetched_at" timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY ("firm_id", "cin", "provider")
      )
    `);
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  const r = (res as { rows?: unknown[] })?.rows;
  return Array.isArray(r) ? (r as Array<Record<string, unknown>>) : [];
}

const toSnap = (r: Record<string, unknown>): McaSnapshot => ({
  provider: String(r.provider) as McaSourceId,
  fetchedAt: new Date(String(r.fetched_at)).toISOString(),
  asOf: String(r.as_of ?? ""),
  covers: String(r.covers ?? "").split(",").filter(Boolean) as McaPart[],
  company: (typeof r.data === "string" ? JSON.parse(r.data) : r.data) as McaCompany,
});

export async function listSnapshots(firmId: string, cin: string): Promise<McaSnapshot[]> {
  await ensureMcaTables();
  const db = await getDb();
  const rows = rowsOf(await db.execute(sql`SELECT * FROM "mca_snapshots" WHERE "firm_id" = ${firmId}::uuid AND "cin" = ${cin} ORDER BY "fetched_at" DESC`));
  return rows.map(toSnap);
}

/** Latest snapshot per CIN for many companies, for the firm-wide status list. No outside calls. */
export async function latestSnapshots(firmId: string, cins: string[]): Promise<Map<string, McaSnapshot[]>> {
  const out = new Map<string, McaSnapshot[]>();
  const list = [...new Set(cins.filter(Boolean))];
  if (list.length === 0) return out;
  await ensureMcaTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`SELECT * FROM "mca_snapshots" WHERE "firm_id" = ${firmId}::uuid AND "cin" IN (${sql.join(list.map((c) => sql`${c}`), sql`, `)}) ORDER BY "fetched_at" DESC`),
  );
  for (const r of rows) {
    const s = toSnap(r);
    const k = String(r.cin);
    out.set(k, [...(out.get(k) ?? []), s]);
  }
  return out;
}

export async function saveSnapshot(firmId: string, snap: McaSnapshot, by: string): Promise<void> {
  await ensureMcaTables();
  const db = await getDb();
  await db.execute(sql`
    INSERT INTO "mca_snapshots" ("firm_id", "cin", "provider", "data", "as_of", "covers", "fetched_by", "fetched_at")
    VALUES (${firmId}::uuid, ${snap.company.cin}, ${snap.provider}, ${JSON.stringify(snap.company)}::jsonb, ${snap.asOf}, ${snap.covers.join(",")}, ${by}, ${snap.fetchedAt})
    ON CONFLICT ("firm_id", "cin", "provider") DO UPDATE SET
      "data" = EXCLUDED."data", "as_of" = EXCLUDED."as_of", "covers" = EXCLUDED."covers", "fetched_by" = EXCLUDED."fetched_by", "fetched_at" = EXCLUDED."fetched_at"`);
}

/**
 * Combines sources into one view: master fields from the newest provider or paste that has them, directors and
 * charges only from a paste (no free API carries them). Each part says where it came from.
 */
export function mergeSnapshots(snaps: McaSnapshot[]): { company: McaCompany; parts: Partial<Record<McaPart, { provider: McaSourceId; asOf: string; fetchedAt: string }>> } | null {
  if (snaps.length === 0) return null;
  const byTime = [...snaps].sort((a, b) => b.fetchedAt.localeCompare(a.fetchedAt));
  const master = byTime.find((s) => s.covers.includes("master") && s.company.name) ?? byTime[0]!;
  const people = byTime.find((s) => s.covers.includes("directors"));
  const charges = byTime.find((s) => s.covers.includes("charges"));
  const company: McaCompany = { ...master.company };
  // A paste can carry fields the API lacks (email, last AGM, balance sheet date, ACTIVE status): fill blanks only.
  for (const s of byTime) {
    for (const k of ["email", "lastAgmDate", "lastBalanceSheetDate", "activeCompliance", "registeredAddress", "status"] as const) {
      if (!company[k] && s.company[k]) company[k] = s.company[k];
    }
  }
  company.directors = people?.company.directors ?? [];
  company.charges = charges?.company.charges ?? [];
  const part = (s: McaSnapshot | undefined) => (s ? { provider: s.provider, asOf: s.asOf || s.fetchedAt.slice(0, 10), fetchedAt: s.fetchedAt } : undefined);
  return {
    company,
    parts: Object.fromEntries(
      Object.entries({ master: part(master), directors: part(people), charges: part(charges) }).filter(([, v]) => v),
    ) as Partial<Record<McaPart, { provider: McaSourceId; asOf: string; fetchedAt: string }>>,
  };
}

export type FetchOutcome =
  | { ok: true; snapshot: McaSnapshot; cached: boolean; stale?: false }
  | { ok: true; snapshot: McaSnapshot; cached: true; stale: true; error: string }
  | { ok: false; reason: "not_configured" | "not_found" | "rate_limited" | "unavailable" | "invalid"; message: string; decoded: CinInfo | null; retryAfterSec?: number };

const NOT_CONFIGURED =
  "Live MCA data needs a free data.gov.in API key (DATA_GOV_IN_API_KEY). Until it is set, copy the company's master data from the MCA V3 portal and paste it here.";

/**
 * Master data for a CIN, from cache when fresh, else from the provider chain. `refresh` skips a fresh cache
 * (still rate-limited). Callers must already have checked that the firm may see this company.
 */
export async function fetchMaster(opts: { firmId: string; userId: string; cin: string; refresh?: boolean; now?: number }): Promise<FetchOutcome> {
  const cin = normaliseCin(opts.cin);
  const decoded = parseCin(cin);
  if (!decoded && !isLlpin(cin)) return { ok: false, reason: "invalid", message: "That is not a valid CIN or LLPIN.", decoded: null };
  const now = opts.now ?? Date.now();
  const cached = (await listSnapshots(opts.firmId, cin)).filter((s) => s.provider !== "paste");
  const newest = cached[0];
  if (newest && !opts.refresh && now - Date.parse(newest.fetchedAt) < FRESH_MS) return { ok: true, snapshot: newest, cached: true };

  const chain = providerChain();
  if (chain.length === 0) {
    if (newest) return { ok: true, snapshot: newest, cached: true, stale: true, error: NOT_CONFIGURED };
    return { ok: false, reason: "not_configured", message: NOT_CONFIGURED, decoded };
  }
  const [firm, user] = await Promise.all([
    consumeRateLimit(`mca:firm:${opts.firmId}`, FIRM_LIMIT.calls, FIRM_LIMIT.windowMs),
    consumeRateLimit(`mca:user:${opts.userId}`, USER_LIMIT.calls, USER_LIMIT.windowMs),
  ]);
  if (!firm.allowed || !user.allowed) {
    const retryAfterSec = Math.max(firm.retryAfterSec, user.retryAfterSec);
    if (newest) return { ok: true, snapshot: newest, cached: true, stale: true, error: `MCA lookups are paused for ${Math.ceil(retryAfterSec / 60)} min. Showing the last copy.` };
    return { ok: false, reason: "rate_limited", message: `Too many MCA lookups. Try again in ${Math.ceil(retryAfterSec / 60)} min.`, decoded, retryAfterSec };
  }

  let lastError = "";
  let notFound = false;
  for (const p of chain) {
    try {
      const r = await p.fetch(cin, AbortSignal.timeout(12_000));
      if (!r) {
        notFound = true;
        continue;
      }
      const snapshot: McaSnapshot = { provider: p.id, fetchedAt: new Date(now).toISOString(), asOf: r.asOf, covers: p.covers, company: { ...r.company, cin } };
      await saveSnapshot(opts.firmId, snapshot, opts.userId);
      return { ok: true, snapshot, cached: false };
    } catch (e) {
      lastError = e instanceof Error ? e.message : "error";
      console.warn(`[mca] ${p.id} failed: ${lastError}`);
    }
  }
  if (newest) return { ok: true, snapshot: newest, cached: true, stale: true, error: "MCA data is not responding. Showing the last copy." };
  if (notFound && !lastError)
    return {
      ok: false,
      reason: "not_found",
      message: "MCA's open data has no company with this CIN yet. New companies can take a month or two to appear; paste the V3 master data instead.",
      decoded,
    };
  return { ok: false, reason: "unavailable", message: "MCA data is not responding. Try again later, or paste the master data from the MCA V3 portal.", decoded };
}
