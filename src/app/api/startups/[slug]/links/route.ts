import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getDb, schema } from "@/db";
import { getStartupBySlug, linkState, ROLE_META } from "@/lib/queries";
import { createLinkSchema } from "@/lib/validation";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { getActiveSessionFromRequest } from "@/lib/security/auth";
import { publishGovernanceEvent } from "@/lib/realtime/bus";
import { gateNewDataRoomLink } from "@/lib/billing/gates";

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const startup = await getStartupBySlug(slug);
    if (!startup) return NextResponse.json({ error: "Startup not found" }, { status: 404 });

    const body = await req.json();
    const parsed = createLinkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    const blocked = await gateNewDataRoomLink(startup);
    if (blocked) return blocked;

    const d = parsed.data;
    const token = `sim-${startup.slug}-${crypto.randomBytes(6).toString("hex")}`;
    const expiresAt = new Date(Date.now() + d.expiresInDays * 86_400_000);
    const roleLabel = ROLE_META[d.role].label.toUpperCase();
    const watermark =
      d.watermark?.trim() ||
      `CONFIDENTIAL · ${roleLabel} · ${d.recipientLabel} · ${startup.name} · SYNTHETIC SIMULATOR`;

    const db = await getDb();
    const [created] = await db
      .insert(schema.shareLinks)
      .values({
        startupId: startup.id,
        documentId: d.documentId ?? null,
        token,
        recipientLabel: d.recipientLabel,
        role: d.role,
        watermark,
        expiresAt,
      })
      .returning();

    const session = await getActiveSessionFromRequest(req);
    const actor = session ? `${session.name} (${session.role})` : "demo-workspace";

    await appendAuditEntry({
      startupId: startup.id,
      startupSlug: startup.slug,
      actor,
      action: "dataroom.link_created",
      resourceType: "share_link",
      resourceId: created!.id,
      summary: `Created ${roleLabel} data-room link for "${d.recipientLabel}" (${d.expiresInDays}d) on ${startup.name}`,
      metadata: { role: d.role, expiresAt: expiresAt.toISOString(), scopedDocument: Boolean(d.documentId) },
      silentRealtime: true,
    });
    // Strictly omit raw share token from SSE broadcast
    publishGovernanceEvent({
      type: "link.created",
      startupSlug: startup.slug,
      summary: `Created ${roleLabel} link for ${d.recipientLabel} on ${startup.name}`,
      actor,
    });

    return NextResponse.json({ link: { ...created!, state: linkState(created!) } }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create share link" },
      { status: 500 },
    );
  }
}
