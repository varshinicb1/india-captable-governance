import { saveOnce } from "@/lib/save-once";
import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/access/guard";
import { refuseFields, readJson, serverError } from "@/lib/access/http";
import { getDb, schema } from "@/db";
import { linkState, ROLE_META } from "@/lib/queries";
import { createLinkSchema } from "@/lib/validation";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { publishGovernanceEvent } from "@/lib/realtime/bus";
import { gateNewDataRoomLink } from "@/lib/billing/gates";
import { setAllowDownload } from "@/lib/dataroom/store";

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "links:manage", { startupSlug: slug });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;

    const read = await readJson(req);
    if (!read.ok) return read.response;
    const body = read.body;
    return await saveOnce(req, g.ctx.userId, "link", read.body, async () => {
      const parsed = createLinkSchema.safeParse(body);
      if (!parsed.success) return refuseFields(parsed.error);

      const d = parsed.data;
      const db = await getDb();
      if (d.documentId) {
        const [doc] = await db
          .select({ id: schema.documents.id })
          .from(schema.documents)
          .where(and(eq(schema.documents.id, d.documentId), eq(schema.documents.startupId, startup.id)))
          .limit(1);
        if (!doc) return NextResponse.json({ error: "Document not found." }, { status: 404 });
      }

      const blocked = await gateNewDataRoomLink(startup);
      if (blocked) return blocked;

      // 192 bits of randomness; the token is the only credential a recipient holds.
      const token = crypto.randomBytes(24).toString("base64url");
      const expiresAt = new Date(Date.now() + d.expiresInDays * 86_400_000);
      const roleLabel = ROLE_META[d.role].label.toUpperCase();
      const watermark =
        d.watermark?.trim() ||
        `CONFIDENTIAL · ${roleLabel} · ${d.recipientLabel} · ${startup.name}`;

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

      const allowDownload = (body as { allowDownload?: unknown })?.allowDownload !== false;
      if (!allowDownload) await setAllowDownload(created!.id, startup.id, false);

      const actor = g.ctx.actor;

      await appendAuditEntry({
        startupId: startup.id,
        startupSlug: startup.slug,
        actor,
        action: "dataroom.link_created",
        resourceType: "share_link",
        resourceId: created!.id,
        summary: `Created ${roleLabel} data-room link for "${d.recipientLabel}" (${d.expiresInDays}d) on ${startup.name}`,
        metadata: { role: d.role, expiresAt: expiresAt.toISOString(), scopedDocument: Boolean(d.documentId), allowDownload },
        silentRealtime: true,
      });
      // Strictly omit raw share token from SSE broadcast
      publishGovernanceEvent({
        type: "link.created",
        startupSlug: startup.slug,
        summary: `Created ${roleLabel} link for ${d.recipientLabel} on ${startup.name}`,
        actor,
      });

      return NextResponse.json({ link: { ...created!, state: linkState(created!), allowDownload } }, { status: 201 });
    });
  } catch (err) {
    return serverError(err, "Failed to create share link");
  }
}
