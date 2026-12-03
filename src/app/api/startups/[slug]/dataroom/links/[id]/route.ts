import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { requirePermission } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { getDb, schema } from "@/db";
import { setAllowDownload } from "@/lib/dataroom/store";
import { appendAuditEntry } from "@/lib/security/audit-chain";

const bodySchema = z.object({ allowDownload: z.boolean() });

/** Turns file downloads on or off for one share link of this company. */
export async function PATCH(req: Request, ctx: { params: Promise<{ slug: string; id: string }> }) {
  try {
    const { slug, id } = await ctx.params;
    const g = await requirePermission(req, "links:manage", { startupSlug: slug });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Validation failed" }, { status: 400 });
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Share link not found" }, { status: 404 });

    const db = await getDb();
    const [link] = await db
      .select()
      .from(schema.shareLinks)
      .where(and(eq(schema.shareLinks.id, id), eq(schema.shareLinks.startupId, startup.id)))
      .limit(1);
    if (!link) return NextResponse.json({ error: "Share link not found" }, { status: 404 });

    await setAllowDownload(link.id, startup.id, parsed.data.allowDownload);
    await appendAuditEntry({
      startupId: startup.id,
      startupSlug: startup.slug,
      actor: g.ctx.actor,
      action: "dataroom.link_downloads",
      resourceType: "share_link",
      resourceId: link.id,
      summary: `${parsed.data.allowDownload ? "Allowed" : "Blocked"} downloads on the data-room link for "${link.recipientLabel}"`,
      metadata: { allowDownload: parsed.data.allowDownload },
      silentRealtime: true,
    });
    return NextResponse.json({ linkId: link.id, allowDownload: parsed.data.allowDownload });
  } catch (err) {
    return serverError(err, "Failed to update the link");
  }
}
