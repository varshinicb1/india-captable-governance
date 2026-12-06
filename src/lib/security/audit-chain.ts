import crypto from "node:crypto";
import { asc, desc, inArray, sql } from "drizzle-orm";
import { getDb, schema, type Db } from "@/db";
import { metrics } from "@/lib/resilience/metrics";
import { publishGovernanceEvent } from "@/lib/realtime/bus";

export const GENESIS_HASH = "0".repeat(64);

export interface AuditPayload {
  seq: number;
  startupId: string | null;
  actor: string;
  action: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  metadata: Record<string, unknown>;
  createdAtIso: string;
}

export interface AuditChainVerification {
  valid: boolean;
  totalEntries: number;
  latestSeq: number;
  headHash: string;
  brokenAtSeq: number | null;
  brokenEntryId: string | null;
  reason: string | null;
  /** Entries whose company was deleted before the foreign key stopped clearing startup_id; verified against the original id. */
  detachedEntries?: number;
}

function canonicalize(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalize(v)}`).join(",")}}`;
}

export function computeEntryHash(prevHash: string, payload: AuditPayload): string {
  const material = `${prevHash}|${canonicalize(payload)}`;
  return crypto.createHash("sha256").update(material, "utf8").digest("hex");
}

/** Verifies an ordered list of audit rows in memory (pure cryptographic check). */
export function verifyAuditRows(
  rows: Array<{
    id: string;
    seq: number;
    startupId: string | null;
    actor: string;
    action: string;
    resourceType: string;
    resourceId: string;
    summary: string;
    metadata: Record<string, unknown>;
    prevHash: string;
    entryHash: string;
    createdAt: Date;
  }>,
): AuditChainVerification {
  if (rows.length === 0) {
    return {
      valid: true,
      totalEntries: 0,
      latestSeq: 0,
      headHash: GENESIS_HASH,
      brokenAtSeq: null,
      brokenEntryId: null,
      reason: null,
    };
  }

  let expectedPrev = GENESIS_HASH;
  let expectedSeq = 1;
  let detached = 0;
  // Until Dec 2026 deleting a company set audit_logs.startup_id to NULL, which changes the hashed payload. Such
  // an entry still verifies if hashing it with one of the platform's company ids (from "startup" entries)
  // reproduces its hash, so a deleted company never reads as tampering, and real tampering still does.
  let candidates: string[] | null = null;
  const companyIds = () =>
    (candidates ??= [
      ...new Set(
        rows.flatMap((r) => [
          ...(r.startupId ? [r.startupId] : []),
          ...(r.resourceType === "startup" ? [r.resourceId] : []),
          ...(typeof r.metadata?.startupId === "string" ? [r.metadata.startupId as string] : []),
        ]),
      ),
    ]);

  for (const row of rows) {
    if (row.seq !== expectedSeq) {
      return {
        valid: false,
        totalEntries: rows.length,
        latestSeq: rows[rows.length - 1]!.seq,
        headHash: rows[rows.length - 1]!.entryHash,
        brokenAtSeq: row.seq,
        brokenEntryId: row.id,
        reason: `Sequence gap or reorder detected: expected seq ${expectedSeq}, found ${row.seq}`,
      };
    }
    if (row.prevHash !== expectedPrev) {
      return {
        valid: false,
        totalEntries: rows.length,
        latestSeq: rows[rows.length - 1]!.seq,
        headHash: rows[rows.length - 1]!.entryHash,
        brokenAtSeq: row.seq,
        brokenEntryId: row.id,
        reason: `Broken prevHash link at seq ${row.seq}: expected ${expectedPrev.slice(0, 12)}…, found ${row.prevHash.slice(0, 12)}…`,
      };
    }
    const hashWith = (startupId: string | null) =>
      computeEntryHash(row.prevHash, {
        seq: row.seq,
        startupId,
        actor: row.actor,
        action: row.action,
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        summary: row.summary,
        metadata: row.metadata ?? {},
        createdAtIso: row.createdAt.toISOString(),
      });
    let ok = hashWith(row.startupId) === row.entryHash;
    if (!ok && row.startupId === null && companyIds().some((id) => hashWith(id) === row.entryHash)) {
      ok = true;
      detached++;
    }
    if (!ok) {
      return {
        valid: false,
        totalEntries: rows.length,
        latestSeq: rows[rows.length - 1]!.seq,
        headHash: rows[rows.length - 1]!.entryHash,
        brokenAtSeq: row.seq,
        brokenEntryId: row.id,
        reason: `Tampered payload detected at seq ${row.seq}: entryHash mismatch`,
      };
    }
    expectedPrev = row.entryHash;
    expectedSeq++;
  }

  const last = rows[rows.length - 1]!;
  return {
    valid: true,
    totalEntries: rows.length,
    latestSeq: last.seq,
    headHash: last.entryHash,
    brokenAtSeq: null,
    brokenEntryId: null,
    reason: null,
    detachedEntries: detached,
  };
}

let appendQueue: Promise<unknown> = Promise.resolve();

/** Appends a SHA-256 hash-chained corporate audit entry atomically (serialized per-process). */
export async function appendAuditEntry(
  input: {
    startupId?: string | null;
    startupSlug?: string;
    actor: string;
    action: string;
    resourceType: string;
    resourceId: string;
    summary: string;
    metadata?: Record<string, unknown>;
    silentRealtime?: boolean;
  },
  providedDb?: Db,
) {
  // Entries written without the full trail (src/lib/audit/trail.ts) still record where the action came from.
  let baseMetadata = input.metadata ?? {};
  if (!baseMetadata.trail && !baseMetadata.network) {
    const { currentRequestNetwork } = await import("@/lib/audit/request-network");
    const network = await currentRequestNetwork().catch(() => null);
    if (network && network.ip !== "unknown") baseMetadata = { ...baseMetadata, network };
  }
  const run = async () => {
    const db = providedDb ?? (await getDb());
    await dropAuditStartupForeignKey(db).catch(() => undefined);
    const [latest] = await db.select().from(schema.auditLogs).orderBy(desc(schema.auditLogs.seq)).limit(1);
    const seq = latest ? latest.seq + 1 : 1;
    const prevHash = latest ? latest.entryHash : GENESIS_HASH;
    // Truncate to millisecond precision for identical ISO round-trip across PG/PGlite
    const createdAt = new Date(Math.floor(Date.now() / 1) * 1);
    const metadata = baseMetadata;
    const entryHash = computeEntryHash(prevHash, {
      seq,
      startupId: input.startupId ?? null,
      actor: input.actor,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      summary: input.summary,
      metadata,
      createdAtIso: createdAt.toISOString(),
    });

    const [inserted] = await db
      .insert(schema.auditLogs)
      .values({
        seq,
        startupId: input.startupId ?? null,
        actor: input.actor,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        summary: input.summary,
        metadata,
        prevHash,
        entryHash,
        createdAt,
      })
      .returning();

    metrics.incAuditAppend();
    if (inserted?.startupId && process.env.WEBHOOKS_DISABLED !== "1") {
      // Outgoing webhooks for the company's organisation, after the response (never blocks the write).
      void import("./webhooks").then(({ dispatchAuditEntry, runInBackground }) => runInBackground(() => dispatchAuditEntry(inserted))).catch(() => undefined);
    }
    if (!input.silentRealtime) {
      publishGovernanceEvent({
        type: "audit.appended",
        startupSlug: input.startupSlug,
        summary: input.summary,
        actor: input.actor,
      });
    }
    return inserted!;
  };

  // Other server instances append too: two can read the same latest row and race for the same seq. The unique
  // seq constraint rejects the loser; re-read the head and try again rather than lose the audit entry.
  const runWithRetry = async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await run();
      } catch (err) {
        const code = (err as { code?: string; cause?: { code?: string } })?.code ?? (err as { cause?: { code?: string } })?.cause?.code;
        if (code !== "23505" || attempt >= 4) throw err;
        await new Promise((r) => setTimeout(r, 20 + Math.random() * 80));
      }
    }
  };
  const next = appendQueue.then(runWithRetry, runWithRetry);
  appendQueue = next.catch(() => {});
  return next;
}

/**
 * Older databases have a foreign key that set audit_logs.startup_id to NULL when a company was deleted, which
 * rewrote history and broke the chain. Dropped once per process; a no-op once gone.
 */
let fkDropped: Promise<void> | null = null;
export function dropAuditStartupForeignKey(db: Db): Promise<void> {
  fkDropped ??= (async () => {
    // Look first: ALTER TABLE locks the table even when there is nothing to drop.
    const res = (await db.execute(sql`SELECT 1 FROM pg_constraint WHERE conname = 'audit_logs_startup_id_startups_id_fk'`)) as unknown;
    const found = Array.isArray(res) ? res.length : ((res as { rows?: unknown[] })?.rows?.length ?? 0);
    if (found > 0) await db.execute(sql`ALTER TABLE "audit_logs" DROP CONSTRAINT IF EXISTS "audit_logs_startup_id_startups_id_fk"`);
  })().catch((e) => {
    fkDropped = null;
    throw e;
  });
  return fkDropped;
}

/**
 * Verifies only the entries of the given companies: each entry's own hash, and that it links to the hash of the
 * entry before it in the platform chain (only that neighbour's hash is read, never its contents). Customers see
 * their own trail's integrity; other tenants' entries, counts and head hash are never loaded or shown.
 */
export async function verifyScopedAuditChain(startupIds: Iterable<string>, providedDb?: Db): Promise<AuditChainVerification> {
  const ids = [...new Set(startupIds)];
  const empty: AuditChainVerification = { valid: true, totalEntries: 0, latestSeq: 0, headHash: GENESIS_HASH, brokenAtSeq: null, brokenEntryId: null, reason: null };
  if (ids.length === 0) return empty;
  const db = providedDb ?? (await getDb());
  const rows = await db.select().from(schema.auditLogs).where(inArray(schema.auditLogs.startupId, ids)).orderBy(asc(schema.auditLogs.seq));
  if (rows.length === 0) return empty;
  const prevSeqs = [...new Set(rows.map((r) => r.seq - 1).filter((n) => n > 0))];
  const prevHash = new Map<number, string>();
  for (let i = 0; i < prevSeqs.length; i += 500) {
    const part = await db
      .select({ seq: schema.auditLogs.seq, entryHash: schema.auditLogs.entryHash })
      .from(schema.auditLogs)
      .where(inArray(schema.auditLogs.seq, prevSeqs.slice(i, i + 500)));
    for (const p of part) prevHash.set(p.seq, p.entryHash);
  }
  const last = rows[rows.length - 1]!;
  const base = { totalEntries: rows.length, latestSeq: last.seq, headHash: last.entryHash };
  for (const row of rows) {
    const expectedPrev = row.seq === 1 ? GENESIS_HASH : prevHash.get(row.seq - 1);
    if (expectedPrev === undefined || row.prevHash !== expectedPrev) {
      return { ...base, valid: false, brokenAtSeq: row.seq, brokenEntryId: row.id, reason: `Broken link before entry ${row.seq}: an entry was removed or changed` };
    }
    const recomputed = computeEntryHash(row.prevHash, {
      seq: row.seq,
      startupId: row.startupId,
      actor: row.actor,
      action: row.action,
      resourceType: row.resourceType,
      resourceId: row.resourceId,
      summary: row.summary,
      metadata: row.metadata ?? {},
      createdAtIso: row.createdAt.toISOString(),
    });
    if (recomputed !== row.entryHash) {
      return { ...base, valid: false, brokenAtSeq: row.seq, brokenEntryId: row.id, reason: `Entry ${row.seq} was changed after it was written` };
    }
  }
  return { ...base, valid: true, brokenAtSeq: null, brokenEntryId: null, reason: null };
}

/** Whole platform chain (every tenant). Operators only: readiness probe with the metrics token, scripts. */
export async function verifyAuditChain(providedDb?: Db): Promise<AuditChainVerification> {
  const db = providedDb ?? (await getDb());
  const rows = await db.select().from(schema.auditLogs).orderBy(asc(schema.auditLogs.seq));
  return verifyAuditRows(rows);
}

export async function listAuditEntries(limit = 100) {
  const db = await getDb();
  return db.select().from(schema.auditLogs).orderBy(desc(schema.auditLogs.seq)).limit(limit);
}
