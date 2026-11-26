import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { getStartupBySlug } from "@/lib/queries";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { getActiveSessionFromRequest } from "@/lib/security/auth";
import { publishGovernanceEvent } from "@/lib/realtime/bus";

const erasureSchema = z.object({
  startupSlug: z.string().trim().min(1),
  subjectLabel: z.string().trim().min(2).max(160),
  reason: z.string().trim().min(3).max(400).default("DPDP Act 2023 s.12 / GDPR Art.17 synthetic erasure drill"),
});

/**
 * DPDP Act 2023 / GDPR Right-to-Erasure Simulator for synthetic test records:
 * Anonymizes matching synthetic data-room recipient labels & revokes their active links while preserving
 * legally required statutory-style cap-table numeric integrity and writing an immutable audit chain entry.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = erasureSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid erasure request", details: parsed.error.flatten().fieldErrors }, { status: 400 });
    }

    const startup = await getStartupBySlug(parsed.data.startupSlug);
    if (!startup) return NextResponse.json({ error: "Startup not found" }, { status: 404 });

    const db = await getDb();
    const links = await db.select().from(schema.shareLinks).where(eq(schema.shareLinks.startupId, startup.id));
    const q = parsed.data.subjectLabel.toLowerCase();
    const matched = links.filter((l) => l.recipientLabel.toLowerCase().includes(q));
    const now = new Date();

    for (const link of matched) {
      await db
        .update(schema.shareLinks)
        .set({
          recipientLabel: "[ERASED — DPDP/GDPR SYNTHETIC DRILL]",
          watermark: `ERASED · ${startup.name} · SYNTHETIC DRILL`,
          revokedAt: link.revokedAt ?? now,
        })
        .where(and(eq(schema.shareLinks.id, link.id), eq(schema.shareLinks.startupId, startup.id)));
    }

    const session = await getActiveSessionFromRequest(req);
    const actor = session ? `${session.name} (${session.role})` : "demo-compliance-officer";

    const audit = await appendAuditEntry({
      startupId: startup.id,
      startupSlug: startup.slug,
      actor,
      action: "compliance.dpdp_erasure_simulated",
      resourceType: "data_subject",
      resourceId: `${startup.slug}:${Date.now()}`,
      summary: `Simulated DPDP/GDPR erasure on ${startup.name}: anonymized & revoked ${matched.length} matching synthetic share link(s)`,
      metadata: {
        matchedLinksCount: matched.length,
        reason: parsed.data.reason,
        syntheticSimulation: true,
      },
      silentRealtime: true,
    });

    publishGovernanceEvent({
      type: "compliance.erasure",
      startupSlug: startup.slug,
      summary: `DPDP/GDPR erasure drill completed on ${startup.name} (${matched.length} link(s) anonymized)`,
      actor,
    });

    return NextResponse.json({
      ok: true,
      simulated: true,
      startupSlug: startup.slug,
      anonymizedLinks: matched.length,
      auditSeq: audit.seq,
      auditEntryHash: audit.entryHash,
      note: "Synthetic demo simulation only. Statutory share registers under Companies Act 2013 carry separate retention duties — consult qualified CS/legal counsel.",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erasure simulation failed" },
      { status: 500 },
    );
  }
}
