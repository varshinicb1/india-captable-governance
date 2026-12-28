import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { requirePermission } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { createInvitation } from "@/lib/access/invitations";
import { permissionsNotTheirs } from "@/lib/access/member-access-rules";
import { canAssignCompanyRole, canAssignOrgRole, COMPANY_ROLES, companyPermissions, ORG_ROLES, orgPermissions, type CompanyRole, type OrgRole } from "@/lib/access/rbac";
import { gateNewTeamMember } from "@/lib/billing/gates";
import { consumeRateLimit } from "@/lib/security/throttle";
import { appendAuditEntry } from "@/lib/security/audit-chain";

const bodySchema = z
  .object({
    email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(160),
    role: z.enum([...ORG_ROLES, ...COMPANY_ROLES] as [string, ...string[]]),
    startupId: z.string().uuid().optional(),
    holderName: z.string().trim().max(160).optional(),
  })
  .refine((d) => (d.startupId ? (COMPANY_ROLES as readonly string[]).includes(d.role) : (ORG_ROLES as readonly string[]).includes(d.role)), {
    message: "Pick an organisation role, or a company role together with a company.",
    path: ["role"],
  });

/**
 * Invites someone by email. Without startupId it's an organisation role; with startupId it's a company role
 * (founder, investor, employee, auditor, company admin) limited to that one company.
 */
export async function POST(req: Request) {
  try {
    const parsed = await parseJson(req, bodySchema);
    if (!parsed.ok) return parsed.response;
    const d = parsed.data;
    const g = d.startupId
      ? await requirePermission(req, "members:invite", { startupId: d.startupId }, { requireVerifiedEmail: true })
      : await requirePermission(req, "members:invite", {}, { requireVerifiedEmail: true });
    if (!g.ok) return g.response;

    const allowed = d.startupId
      ? canAssignCompanyRole({ orgRole: g.ctx.orgRole, companyRole: g.ctx.companyRole }, d.role as (typeof COMPANY_ROLES)[number])
      : canAssignOrgRole(g.ctx.orgRole, d.role as (typeof ORG_ROLES)[number]);
    if (!allowed) return NextResponse.json({ error: "Your role can't invite people with that role." }, { status: 403 });
    const roleGives = d.startupId ? companyPermissions(d.role as CompanyRole) : orgPermissions(d.role as OrgRole);
    if (permissionsNotTheirs(g.ctx.orgRole, g.ctx.permissions, roleGives).length > 0) {
      return NextResponse.json({ error: "That role includes access you don't have yourself." }, { status: 403 });
    }
    // An organisation role opens every company, so someone limited to a few can only invite to one of those.
    if (!d.startupId && g.ctx.allowedStartupIds) {
      return NextResponse.json({ error: "You can only invite people to companies you can open yourself. Pick a company." }, { status: 403 });
    }

    if (!(await consumeRateLimit(`invite:${g.ctx.userId}`, 30, 60 * 60_000)).allowed) {
      return NextResponse.json({ error: "You've sent a lot of invitations. Try again in an hour." }, { status: 429 });
    }

    if (!d.startupId) {
      const blocked = await gateNewTeamMember(g.ctx.firmId!);
      if (blocked) return blocked;
    }

    const db = await getDb();
    const [firm] = await db.select().from(schema.firms).where(eq(schema.firms.id, g.ctx.firmId!)).limit(1);
    const { invitation, delivered, acceptUrl } = await createInvitation(req, {
      firmId: firm!.id,
      firmName: firm!.name,
      startupId: g.ctx.startup?.id ?? null,
      startupName: g.ctx.startup?.name ?? null,
      email: d.email,
      role: d.role as never,
      holderName: d.holderName,
      invitedBy: { id: g.ctx.userId, name: g.ctx.name },
    });
    await appendAuditEntry({
      startupId: g.ctx.startup?.id ?? null,
      actor: g.ctx.actor,
      action: "org.invitation_sent",
      resourceType: "invitation",
      resourceId: invitation.id,
      summary: `Invited someone as ${d.role}${g.ctx.startup ? ` on ${g.ctx.startup.name}` : ""}`,
      metadata: { role: d.role, startupId: g.ctx.startup?.id ?? null },
      silentRealtime: true,
    });
    return NextResponse.json(
      {
        ok: true,
        delivered,
        // Until an email provider is configured, the inviter (already allowed to invite) gets the link to send
        // themselves. It only works for the invited email address and expires in 7 days.
        ...(delivered ? {} : { shareLink: acceptUrl }),
        invitation: { id: invitation.id, email: invitation.email, role: invitation.role, expiresAt: invitation.expiresAt },
      },
      { status: 201 },
    );
  } catch (err) {
    return serverError(err, "Send invitation");
  }
}
