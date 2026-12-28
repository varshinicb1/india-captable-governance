import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { requirePermission } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { permissionsNotTheirs } from "@/lib/access/member-access-rules";
import { canAssignCompanyRole, COMPANY_ROLES, companyPermissions, isCompanyRole } from "@/lib/access/rbac";
import { watchBooksAccess } from "@/lib/books/access";
import { appendAuditEntry } from "@/lib/security/audit-chain";

const patchSchema = z.object({ role: z.enum(COMPANY_ROLES), holderName: z.string().trim().max(160).optional().nullable() });

async function loadTarget(startupId: string, userId: string) {
  const db = await getDb();
  const [row] = await db
    .select({ m: schema.companyMemberships, u: schema.workspaceUsers })
    .from(schema.companyMemberships)
    .innerJoin(schema.workspaceUsers, eq(schema.workspaceUsers.id, schema.companyMemberships.userId))
    .where(and(eq(schema.companyMemberships.startupId, startupId), eq(schema.companyMemberships.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function PATCH(req: Request, { params }: { params: Promise<{ slug: string; userId: string }> }) {
  try {
    const { slug, userId } = await params;
    const g = await requirePermission(req, "members:manage", { startupSlug: slug }, { requireVerifiedEmail: true });
    if (!g.ok) return g.response;
    const parsed = await parseJson(req, patchSchema);
    if (!parsed.ok) return parsed.response;
    if (userId === g.ctx.userId) return NextResponse.json({ error: "You can't change your own role." }, { status: 400 });
    const target = await loadTarget(g.ctx.startup!.id, userId);
    if (!target || !isCompanyRole(target.m.role)) return NextResponse.json({ error: "Member not found." }, { status: 404 });
    const actor = { orgRole: g.ctx.orgRole, companyRole: g.ctx.companyRole };
    if (!canAssignCompanyRole(actor, target.m.role) || !canAssignCompanyRole(actor, parsed.data.role)) {
      return NextResponse.json({ error: "Your role can't make this change." }, { status: 403 });
    }
    if (permissionsNotTheirs(g.ctx.orgRole, g.ctx.permissions, companyPermissions(parsed.data.role)).length > 0) {
      return NextResponse.json({ error: "That role includes access you don't have yourself." }, { status: 403 });
    }
    const db = await getDb();
    const endBooks = await watchBooksAccess(target.u);
    await db
      .update(schema.companyMemberships)
      .set({
        role: parsed.data.role,
        ...(parsed.data.holderName !== undefined ? { holderName: parsed.data.holderName || null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.companyMemberships.id, target.m.id));
    await endBooks();
    await appendAuditEntry({
      startupId: g.ctx.startup!.id,
      actor: g.ctx.actor,
      action: "company.member_role_changed",
      resourceType: "company_membership",
      resourceId: target.m.id,
      summary: `${target.u.name}'s role on ${g.ctx.startup!.name} changed from ${target.m.role} to ${parsed.data.role}`,
      metadata: { from: target.m.role, to: parsed.data.role },
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return serverError(err, "Change company role");
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ slug: string; userId: string }> }) {
  try {
    const { slug, userId } = await params;
    const g = await requirePermission(req, "company:read", { startupSlug: slug });
    if (!g.ok) return g.response;
    const leaving = userId === g.ctx.userId;
    if (!leaving && !g.ctx.permissions.has("members:manage")) {
      return NextResponse.json({ error: "Your role doesn't allow this action for this company." }, { status: 403 });
    }
    const target = await loadTarget(g.ctx.startup!.id, userId);
    if (!target || !isCompanyRole(target.m.role)) return NextResponse.json({ error: "Member not found." }, { status: 404 });
    if (!leaving && !canAssignCompanyRole({ orgRole: g.ctx.orgRole, companyRole: g.ctx.companyRole }, target.m.role)) {
      return NextResponse.json({ error: "Your role can't remove this member." }, { status: 403 });
    }
    const db = await getDb();
    const endBooks = await watchBooksAccess(target.u);
    await db.delete(schema.companyMemberships).where(eq(schema.companyMemberships.id, target.m.id));
    await endBooks();
    await appendAuditEntry({
      startupId: g.ctx.startup!.id,
      actor: g.ctx.actor,
      action: leaving ? "company.member_left" : "company.member_removed",
      resourceType: "company_membership",
      resourceId: target.m.id,
      summary: `${target.u.name} ${leaving ? "left" : "was removed from"} ${g.ctx.startup!.name}`,
      metadata: { role: target.m.role },
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return serverError(err, "Remove company member");
  }
}
