import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { requirePermission } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { sendSecurityNotice } from "@/lib/access/tokens";
import { verifyPassword } from "@/lib/security/auth";
import { appendAuditEntry } from "@/lib/security/audit-chain";

const bodySchema = z.object({
  userId: z.string().uuid(),
  password: z.string().max(512).optional(),
});

/** Makes another existing member the owner. The current owner becomes an admin. */
export async function POST(req: Request) {
  try {
    const g = await requirePermission(req, "org:transfer", {}, { requireVerifiedEmail: true });
    if (!g.ok) return g.response;
    const parsed = await parseJson(req, bodySchema);
    if (!parsed.ok) return parsed.response;
    const { user } = g.ctx;
    const hasPassword = user.authProvider === "password" || user.authProvider === "google+password";
    if (hasPassword && (!parsed.data.password || !verifyPassword(parsed.data.password, user.passwordHash))) {
      return NextResponse.json({ error: "Your password is incorrect." }, { status: 403 });
    }
    if (parsed.data.userId === user.id) return NextResponse.json({ error: "You already own this organisation." }, { status: 400 });
    const db = await getDb();
    const firmId = g.ctx.firmId!;
    const [target] = await db
      .select({ m: schema.orgMemberships, u: schema.workspaceUsers })
      .from(schema.orgMemberships)
      .innerJoin(schema.workspaceUsers, eq(schema.workspaceUsers.id, schema.orgMemberships.userId))
      .where(and(eq(schema.orgMemberships.firmId, firmId), eq(schema.orgMemberships.userId, parsed.data.userId)))
      .limit(1);
    if (!target || target.u.deletedAt) return NextResponse.json({ error: "Pick someone who's already a member." }, { status: 404 });
    if (!target.u.emailVerifiedAt) {
      return NextResponse.json({ error: "The new owner needs to verify their email first." }, { status: 400 });
    }
    await db.update(schema.orgMemberships).set({ role: "owner", updatedAt: new Date() }).where(eq(schema.orgMemberships.id, target.m.id));
    await db
      .update(schema.orgMemberships)
      .set({ role: "admin", updatedAt: new Date() })
      .where(and(eq(schema.orgMemberships.firmId, firmId), eq(schema.orgMemberships.userId, user.id)));
    const [firm] = await db.select().from(schema.firms).where(eq(schema.firms.id, firmId)).limit(1);
    await appendAuditEntry({
      actor: g.ctx.actor,
      action: "org.ownership_transferred",
      resourceType: "firm",
      resourceId: firmId,
      summary: `Ownership of "${firm!.name}" transferred from ${user.name} to ${target.u.name}`,
      metadata: { from: user.id, to: target.u.id },
      silentRealtime: true,
    });
    await sendSecurityNotice(user, `You transferred ownership of ${firm!.name} to ${target.u.name}`);
    await sendSecurityNotice(target.u, `You are now the owner of ${firm!.name}`);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return serverError(err, "Transfer ownership");
  }
}
