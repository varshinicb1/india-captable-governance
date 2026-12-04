import { NextResponse } from "next/server";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requirePermission } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { maskEmail } from "@/lib/access/invitations";
import { listMemberAccess } from "@/lib/access/member-access";

/** Members of the active organisation, plus pending invitations for people who can manage members. */
export async function GET(req: Request) {
  try {
    const g = await requirePermission(req, "members:read");
    if (!g.ok) return g.response;
    const db = await getDb();
    const rows = await db
      .select({ m: schema.orgMemberships, u: schema.workspaceUsers })
      .from(schema.orgMemberships)
      .innerJoin(schema.workspaceUsers, eq(schema.workspaceUsers.id, schema.orgMemberships.userId))
      .where(eq(schema.orgMemberships.firmId, g.ctx.firmId!))
      .orderBy(asc(schema.workspaceUsers.name));
    const canManage = g.ctx.permissions.has("members:manage");
    const invites = canManage
      ? await db
          .select({ i: schema.invitations, s: schema.startups })
          .from(schema.invitations)
          .leftJoin(schema.startups, eq(schema.startups.id, schema.invitations.startupId))
          .where(
            and(
              eq(schema.invitations.firmId, g.ctx.firmId!),
              isNull(schema.invitations.acceptedAt),
              isNull(schema.invitations.revokedAt),
            ),
          )
          .orderBy(desc(schema.invitations.createdAt))
      : [];
    const access = canManage ? new Map((await listMemberAccess(g.ctx.firmId!)).map((a) => [a.userId, a])) : new Map();
    return NextResponse.json(
      {
        myRole: g.ctx.orgRole,
        myPermissions: [...g.ctx.permissions],
        canManage,
        canInvite: g.ctx.permissions.has("members:invite"),
        members: rows.map(({ m, u }) => ({
          userId: u.id,
          name: u.name,
          // Contact details are visible to people who manage members; others see a masked address.
          email: canManage || u.id === g.ctx.userId ? u.email : maskEmail(u.email),
          title: u.title,
          role: m.role,
          mfaEnabled: canManage ? u.mfaEnabled : undefined,
          lastLoginAt: canManage ? u.lastLoginAt : undefined,
          joinedAt: m.createdAt,
          isYou: u.id === g.ctx.userId,
          // Per-member access the primary user set (only for people who manage members).
          access: canManage && access.has(u.id)
            ? { granted: access.get(u.id)!.granted, revoked: access.get(u.id)!.revoked, companyIds: access.get(u.id)!.companyIds }
            : canManage
              ? { granted: [], revoked: [], companyIds: null }
              : undefined,
        })),
        invitations: invites.map(({ i, s }) => ({
          id: i.id,
          email: i.email,
          role: i.role,
          company: s ? { id: s.id, name: s.name, slug: s.slug } : null,
          expiresAt: i.expiresAt,
          expired: i.expiresAt.getTime() < Date.now(),
          createdAt: i.createdAt,
        })),
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (err) {
    return serverError(err, "List members");
  }
}
