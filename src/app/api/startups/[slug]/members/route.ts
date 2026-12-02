import { NextResponse } from "next/server";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requirePermission } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { maskEmail } from "@/lib/access/invitations";

/** People with a company-level role on this company, plus pending company invitations. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const g = await requirePermission(req, "members:read", { startupSlug: slug });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;
    const db = await getDb();
    const rows = await db
      .select({ m: schema.companyMemberships, u: schema.workspaceUsers })
      .from(schema.companyMemberships)
      .innerJoin(schema.workspaceUsers, eq(schema.workspaceUsers.id, schema.companyMemberships.userId))
      .where(eq(schema.companyMemberships.startupId, startup.id))
      .orderBy(asc(schema.workspaceUsers.name));
    const canManage = g.ctx.permissions.has("members:invite");
    const invites = canManage
      ? await db
          .select()
          .from(schema.invitations)
          .where(and(eq(schema.invitations.startupId, startup.id), isNull(schema.invitations.acceptedAt), isNull(schema.invitations.revokedAt)))
          .orderBy(desc(schema.invitations.createdAt))
      : [];
    return NextResponse.json(
      {
        company: { id: startup.id, name: startup.name, slug: startup.slug },
        canManage,
        members: rows.map(({ m, u }) => ({
          userId: u.id,
          name: u.name,
          email: canManage || u.id === g.ctx.userId ? u.email : maskEmail(u.email),
          role: m.role,
          holderName: canManage ? m.holderName : undefined,
          joinedAt: m.createdAt,
          isYou: u.id === g.ctx.userId,
        })),
        invitations: invites.map((i) => ({ id: i.id, email: i.email, role: i.role, expiresAt: i.expiresAt, holderName: i.holderName })),
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (err) {
    return serverError(err, "List company members");
  }
}
