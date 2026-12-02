import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { linkState } from "@/lib/queries";
import { patchLinkSchema } from "@/lib/validation";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { publishGovernanceEvent } from "@/lib/realtime/bus";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await req.json();
    const parsed = patchLinkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    const db = await getDb();
    const [existing] = await db.select().from(schema.shareLinks).where(eq(schema.shareLinks.id, id)).limit(1);
    if (!existing) return NextResponse.json({ error: "Share link not found" }, { status: 404 });

    const g = await requirePermission(req, "links:manage", { startupId: existing.startupId });
    if (!g.ok) return g.response;

    const actor = g.ctx.actor;

    if (parsed.data.action === "revoke") {
      const [updated] = await db
        .update(schema.shareLinks)
        .set({ revokedAt: new Date() })
        .where(eq(schema.shareLinks.id, id))
        .returning();

      await appendAuditEntry({
        startupId: existing.startupId,
        actor,
        action: "dataroom.link_revoked",
        resourceType: "share_link",
        resourceId: existing.id,
        summary: `Revoked ${existing.role.toUpperCase()} data-room link for "${existing.recipientLabel}"`,
        metadata: { role: existing.role },
        silentRealtime: true,
      });
      publishGovernanceEvent({
        type: "link.revoked",
        summary: `Revoked data-room link for ${existing.recipientLabel}`,
        actor,
      });

      return NextResponse.json({ link: { ...updated!, state: linkState(updated!) } });
    }

    const newExpiry = new Date(Date.now() + parsed.data.extendDays * 86_400_000);
    const [updated] = await db
      .update(schema.shareLinks)
      .set({ expiresAt: newExpiry, revokedAt: null })
      .where(eq(schema.shareLinks.id, id))
      .returning();

    await appendAuditEntry({
      startupId: existing.startupId,
      actor,
      action: "dataroom.link_extended",
      resourceType: "share_link",
      resourceId: existing.id,
      summary: `Re-enabled ${existing.role.toUpperCase()} link for "${existing.recipientLabel}" (+${parsed.data.extendDays}d)`,
      metadata: { role: existing.role, expiresAt: newExpiry.toISOString() },
      silentRealtime: true,
    });
    publishGovernanceEvent({
      type: "link.extended",
      summary: `Extended data-room link for ${existing.recipientLabel}`,
      actor,
    });

    return NextResponse.json({ link: { ...updated!, state: linkState(updated!) } });
  } catch (err) {
    return serverError(err, "Failed to update share link");
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const db = await getDb();
    const [target] = await db.select().from(schema.shareLinks).where(eq(schema.shareLinks.id, id)).limit(1);
    if (!target) return NextResponse.json({ error: "Share link not found" }, { status: 404 });
    const g = await requirePermission(req, "links:manage", { startupId: target.startupId });
    if (!g.ok) return g.response;
    const [deleted] = await db.delete(schema.shareLinks).where(eq(schema.shareLinks.id, id)).returning();
    if (!deleted) return NextResponse.json({ error: "Share link not found" }, { status: 404 });

    const actor = g.ctx.actor;
    await appendAuditEntry({
      startupId: deleted.startupId,
      actor,
      action: "dataroom.link_deleted",
      resourceType: "share_link",
      resourceId: deleted.id,
      summary: `Deleted data-room link for "${deleted.recipientLabel}"`,
      metadata: { role: deleted.role },
      silentRealtime: true,
    });
    publishGovernanceEvent({ type: "link.deleted", summary: `Deleted link for ${deleted.recipientLabel}`, actor });

    return NextResponse.json({ deletedId: deleted.id });
  } catch (err) {
    return serverError(err, "Failed to delete share link");
  }
}
