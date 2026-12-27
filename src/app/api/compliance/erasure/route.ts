import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { requirePermission } from "@/lib/access/guard";
import { readJson, serverError } from "@/lib/access/http";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { publishGovernanceEvent } from "@/lib/realtime/bus";

const erasureSchema = z.object({
  startupSlug: z.string().trim().min(1),
  subjectLabel: z.string().trim().min(2).max(160),
  reason: z.string().trim().min(3).max(400).default("Erasure request under DPDP Act 2023 s.12 / GDPR Art. 17"),
});

/**
 * DPDP Act 2023 / GDPR Right-to-Erasure Simulator for synthetic test records:
 * Anonymizes matching synthetic data-room recipient labels & revokes their active links while preserving
 * legally required statutory-style cap-table numeric integrity and writing an immutable audit chain entry.
 */
export async function POST(req: Request) {
  try {
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const body = read.body;
    const parsed = erasureSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid erasure request", details: parsed.error.flatten().fieldErrors }, { status: 400 });
    }

    const g = await requirePermission(req, "compliance:manage", { startupSlug: parsed.data.startupSlug });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;

    const db = await getDb();
    const links = await db.select().from(schema.shareLinks).where(eq(schema.shareLinks.startupId, startup.id));
    const q = parsed.data.subjectLabel.toLowerCase();
    const matched = links.filter((l) => l.recipientLabel.toLowerCase().includes(q));
    const now = new Date();

    for (const link of matched) {
      await db
        .update(schema.shareLinks)
        .set({
          recipientLabel: "[Erased on request]",
          watermark: `Erased · ${startup.name}`,
          revokedAt: link.revokedAt ?? now,
        })
        .where(and(eq(schema.shareLinks.id, link.id), eq(schema.shareLinks.startupId, startup.id)));
    }

    const actor = g.ctx.actor;

    const audit = await appendAuditEntry({
      startupId: startup.id,
      startupSlug: startup.slug,
      actor,
      action: "compliance.dpdp_erasure_simulated",
      resourceType: "data_subject",
      resourceId: `${startup.slug}:${Date.now()}`,
      summary: `Erasure request on ${startup.name}: anonymised and revoked ${matched.length} matching share link(s)`,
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
      note: "Statutory share registers under the Companies Act 2013 must be retained and are not erased. Consult your company secretary or lawyer about retention duties.",
    });
  } catch (err) {
    return serverError(err, "Erasure");
  }
}
