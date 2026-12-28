import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { countOwners } from "@/lib/access/accounts";
import { requirePermission, requireSession } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { canAssignOrgRole, canManageOrgMember, isOrgRole, ORG_ROLES, orgPermissions } from "@/lib/access/rbac";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { deleteMemberAccess, getMemberAccess, permissionsNotTheirs, saveMemberAccess, validateAccessChange } from "@/lib/access/member-access";
import { recordAudit } from "@/lib/audit/trail";
import { watchBooksAccess } from "@/lib/books/access";

const accessSchema = z.object({
  granted: z.array(z.string().max(40)).max(60).default([]),
  revoked: z.array(z.string().max(40)).max(60).default([]),
  companyIds: z.array(z.string().uuid()).max(500).nullable().default(null),
});

/**
 * Sets one member's access on top of their role: permissions added or removed, and which of the
 * organisation's companies they may work on. Owners and admins manage members below them; nobody
 * can give a permission they don't hold, and owners can't be restricted.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ userId: string }> }) {
  try {
    const g = await requirePermission(req, "members:manage", {}, { requireVerifiedEmail: true });
    if (!g.ok) return g.response;
    const { userId } = await params;
    const parsed = await parseJson(req, accessSchema);
    if (!parsed.ok) return parsed.response;
    if (userId === g.ctx.userId) return NextResponse.json({ error: "You can't change your own access." }, { status: 400 });
    const firmId = g.ctx.firmId!;
    const target = await loadMembership(firmId, userId);
    if (!target || !isOrgRole(target.m.role)) return NextResponse.json({ error: "Member not found." }, { status: 404 });
    if (!canManageOrgMember(g.ctx.orgRole, target.m.role)) {
      return NextResponse.json({ error: "Your role can't change this member's access." }, { status: 403 });
    }
    const db = await getDb();
    const firmCompanies = await db.select({ id: schema.startups.id }).from(schema.startups).where(eq(schema.startups.firmId, firmId));
    const check = validateAccessChange({
      granterPerms: g.ctx.permissions,
      targetRole: target.m.role,
      granted: parsed.data.granted,
      revoked: parsed.data.revoked,
      companyIds: parsed.data.companyIds,
      firmCompanyIds: new Set(firmCompanies.map((c) => c.id)),
    });
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
    // An admin limited to some companies can't hand out the others.
    if (g.ctx.allowedStartupIds && (check.companyIds === null || check.companyIds.some((id) => !g.ctx.allowedStartupIds!.has(id)))) {
      return NextResponse.json({ error: "You can only give access to companies you can open yourself." }, { status: 403 });
    }
    const endBooks = await watchBooksAccess(target.u);
    await saveMemberAccess({ firmId, userId, granted: check.granted, revoked: check.revoked, companyIds: check.companyIds, updatedBy: g.ctx.actor });
    await endBooks();
    const parts = [
      check.granted.length ? `added ${check.granted.join(", ")}` : "",
      check.revoked.length ? `removed ${check.revoked.join(", ")}` : "",
      check.companyIds === null ? "all companies" : `${check.companyIds.length} compan${check.companyIds.length === 1 ? "y" : "ies"} only`,
    ].filter(Boolean);
    await recordAudit(req, g.ctx, {
      action: "org.member_access_changed",
      category: "team",
      resourceType: "org_membership",
      resourceId: target.m.id,
      summary: `${target.u.name}'s access changed: ${parts.join("; ")}`,
      startupId: null,
      firmId,
      onBehalfOf: { kind: "member", id: userId, name: target.u.name },
      metadata: { userId, role: target.m.role, granted: check.granted, revoked: check.revoked, companyIds: check.companyIds },
    });
    return NextResponse.json({ ok: true, access: { granted: check.granted, revoked: check.revoked, companyIds: check.companyIds } });
  } catch (err) {
    return serverError(err, "Change member access");
  }
}

const patchSchema = z.object({ role: z.enum(ORG_ROLES) });

async function loadMembership(firmId: string, userId: string) {
  const db = await getDb();
  const [row] = await db
    .select({ m: schema.orgMemberships, u: schema.workspaceUsers })
    .from(schema.orgMemberships)
    .innerJoin(schema.workspaceUsers, eq(schema.workspaceUsers.id, schema.orgMemberships.userId))
    .where(and(eq(schema.orgMemberships.firmId, firmId), eq(schema.orgMemberships.userId, userId)))
    .limit(1);
  return row ?? null;
}

/** Changes a member's organisation role. Ownership moves only through /api/org/transfer. */
export async function PATCH(req: Request, { params }: { params: Promise<{ userId: string }> }) {
  try {
    const g = await requirePermission(req, "members:manage", {}, { requireVerifiedEmail: true });
    if (!g.ok) return g.response;
    const { userId } = await params;
    const parsed = await parseJson(req, patchSchema);
    if (!parsed.ok) return parsed.response;
    if (userId === g.ctx.userId) return NextResponse.json({ error: "You can't change your own role." }, { status: 400 });
    const target = await loadMembership(g.ctx.firmId!, userId);
    if (!target || !isOrgRole(target.m.role)) return NextResponse.json({ error: "Member not found." }, { status: 404 });
    if (!canManageOrgMember(g.ctx.orgRole, target.m.role) || !canAssignOrgRole(g.ctx.orgRole, parsed.data.role)) {
      return NextResponse.json({ error: "Your role can't make this change." }, { status: 403 });
    }
    if (permissionsNotTheirs(g.ctx.orgRole, g.ctx.permissions, orgPermissions(parsed.data.role)).length > 0) {
      return NextResponse.json({ error: "That role includes access you don't have yourself." }, { status: 403 });
    }
    if (g.ctx.allowedStartupIds) {
      const theirs = (await getMemberAccess(g.ctx.firmId!, userId))?.companyIds ?? null;
      if (theirs === null || theirs.some((id) => !g.ctx.allowedStartupIds!.has(id))) {
        return NextResponse.json({ error: "This member works on companies you can't open." }, { status: 403 });
      }
    }
    const db = await getDb();
    const endBooks = await watchBooksAccess(target.u);
    await db
      .update(schema.orgMemberships)
      .set({ role: parsed.data.role, updatedAt: new Date() })
      .where(eq(schema.orgMemberships.id, target.m.id));
    await endBooks();
    await appendAuditEntry({
      actor: g.ctx.actor,
      action: "org.member_role_changed",
      resourceType: "org_membership",
      resourceId: target.m.id,
      summary: `${target.u.name}'s role changed from ${target.m.role} to ${parsed.data.role}`,
      metadata: { from: target.m.role, to: parsed.data.role, userId },
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return serverError(err, "Change member role");
  }
}

/** Removes a member from the organisation (or lets a member leave). Also removes their company roles here. */
export async function DELETE(req: Request, { params }: { params: Promise<{ userId: string }> }) {
  try {
    const { userId } = await params;
    const base = await requireSession(req);
    if (!base.ok) return base.response;
    const leaving = userId === base.ctx.user.id;
    const g = leaving
      ? await requirePermission(req, "org:read")
      : await requirePermission(req, "members:manage", {}, { requireVerifiedEmail: true });
    if (!g.ok) return g.response;
    const firmId = g.ctx.firmId!;
    const target = await loadMembership(firmId, userId);
    if (!target || !isOrgRole(target.m.role)) return NextResponse.json({ error: "Member not found." }, { status: 404 });
    if (leaving) {
      if (target.m.role === "owner" && (await countOwners(firmId)) <= 1) {
        return NextResponse.json({ error: "Transfer ownership before leaving this organisation." }, { status: 409 });
      }
    } else if (!canManageOrgMember(g.ctx.orgRole, target.m.role)) {
      return NextResponse.json({ error: "Your role can't remove this member." }, { status: 403 });
    }
    const db = await getDb();
    const endBooks = await watchBooksAccess(target.u);
    await db.delete(schema.orgMemberships).where(eq(schema.orgMemberships.id, target.m.id));
    await deleteMemberAccess(firmId, userId);
    const firmStartups = await db.select({ id: schema.startups.id }).from(schema.startups).where(eq(schema.startups.firmId, firmId));
    if (firmStartups.length > 0) {
      await db
        .delete(schema.companyMemberships)
        .where(and(eq(schema.companyMemberships.userId, userId), inArray(schema.companyMemberships.startupId, firmStartups.map((s) => s.id))));
    }
    await endBooks();
    if (target.u.activeFirmId === firmId) {
      await db.update(schema.workspaceUsers).set({ activeFirmId: null }).where(eq(schema.workspaceUsers.id, userId));
    }
    await appendAuditEntry({
      actor: g.ctx.actor,
      action: leaving ? "org.member_left" : "org.member_removed",
      resourceType: "org_membership",
      resourceId: target.m.id,
      summary: leaving ? `${target.u.name} left the organisation` : `${target.u.name} was removed from the organisation`,
      metadata: { userId, role: target.m.role },
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return serverError(err, "Remove member");
  }
}
