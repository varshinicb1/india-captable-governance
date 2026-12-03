import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { requirePermission } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { appendAuditEntry } from "@/lib/security/audit-chain";

/** Cancels a pending invitation in the active organisation. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const g = await requirePermission(req, "members:manage");
    if (!g.ok) return g.response;
    const { id } = await params;
    if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Invitation not found." }, { status: 404 });
    const db = await getDb();
    const rows = await db
      .update(schema.invitations)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(schema.invitations.id, id),
          eq(schema.invitations.firmId, g.ctx.firmId!),
          isNull(schema.invitations.acceptedAt),
          isNull(schema.invitations.revokedAt),
        ),
      )
      .returning({ id: schema.invitations.id });
    if (rows.length === 0) return NextResponse.json({ error: "Invitation not found." }, { status: 404 });
    await appendAuditEntry({
      actor: g.ctx.actor,
      action: "org.invitation_revoked",
      resourceType: "invitation",
      resourceId: id,
      summary: "An invitation was cancelled",
      metadata: {},
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return serverError(err, "Cancel invitation");
  }
}
