import crypto from "node:crypto";
import { asc, desc } from "drizzle-orm";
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
  // Before the startup_id foreign key was dropped, deleting a company set startup_id to NULL on its audit rows,
  // which changed the hashed payload. Recover the original id from the ids the chain itself recorded; the payload
  // must still hash exactly, so this restores a value and never accepts a changed one.
  let companyIds: string[] | null = null;
  const knownCompanyIds = () =>
    (companyIds ??= [
      ...new Set(
        rows.flatMap((r) => [r.startupId, r.resourceType === "startup" ? r.resourceId : null]).filter((v): v is string => Boolean(v)),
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
    let matches = hashWith(row.startupId) === row.entryHash;
    if (!matches && row.startupId === null) matches = knownCompanyIds().some((id) => hashWith(id) === row.entryHash);
    if (!matches) {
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
  const run = async () => {
    const db = providedDb ?? (await getDb());
    const [latest] = await db.select().from(schema.auditLogs).orderBy(desc(schema.auditLogs.seq)).limit(1);
    const seq = latest ? latest.seq + 1 : 1;
    const prevHash = latest ? latest.entryHash : GENESIS_HASH;
    // Truncate to millisecond precision for identical ISO round-trip across PG/PGlite
    const createdAt = new Date(Math.floor(Date.now() / 1) * 1);
    const metadata = input.metadata ?? {};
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

export async function verifyAuditChain(providedDb?: Db): Promise<AuditChainVerification> {
  const db = providedDb ?? (await getDb());
  const rows = await db.select().from(schema.auditLogs).orderBy(asc(schema.auditLogs.seq));
  return verifyAuditRows(rows);
}

export async function listAuditEntries(limit = 100) {
  const db = await getDb();
  return db.select().from(schema.auditLogs).orderBy(desc(schema.auditLogs.seq)).limit(limit);
}
