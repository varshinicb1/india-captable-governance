import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { appBaseUrl, sendEmail } from "@/lib/email/mailer";
import { generateToken, hashToken } from "@/lib/security/auth";
import { COMPANY_ROLE_LABELS, ORG_ROLE_LABELS, isCompanyRole, isOrgRole, type CompanyRole, type OrgRole } from "./rbac";

const INVITE_TTL_MS = 7 * 24 * 60 * 60_000;

export type InvitationRow = typeof schema.invitations.$inferSelect;

export function roleLabel(role: string): string {
  if (isOrgRole(role)) return ORG_ROLE_LABELS[role].label;
  if (isCompanyRole(role)) return COMPANY_ROLE_LABELS[role].label;
  return role;
}

export async function createInvitation(
  req: Request,
  params: {
    firmId: string;
    firmName: string;
    startupId?: string | null;
    startupName?: string | null;
    email: string;
    role: OrgRole | CompanyRole;
    holderName?: string | null;
    invitedBy: { id: string; name: string };
  },
): Promise<{ invitation: InvitationRow; delivered: boolean; acceptUrl: string }> {
  const db = await getDb();
  const email = params.email.trim().toLowerCase();
  // Replace any pending invite for the same person and scope, so only the newest link works.
  const pending = await db
    .select()
    .from(schema.invitations)
    .where(
      and(
        eq(schema.invitations.firmId, params.firmId),
        eq(schema.invitations.email, email),
        isNull(schema.invitations.acceptedAt),
        isNull(schema.invitations.revokedAt),
      ),
    );
  for (const p of pending) {
    if ((p.startupId ?? null) === (params.startupId ?? null)) {
      await db.update(schema.invitations).set({ revokedAt: new Date() }).where(eq(schema.invitations.id, p.id));
    }
  }
  const token = generateToken(32);
  const [invitation] = await db
    .insert(schema.invitations)
    .values({
      firmId: params.firmId,
      startupId: params.startupId ?? null,
      email,
      role: params.role,
      holderName: params.holderName ?? null,
      tokenHash: hashToken(token),
      invitedBy: params.invitedBy.id,
      expiresAt: new Date(Date.now() + INVITE_TTL_MS),
    })
    .returning();
  const where = params.startupName ? `${params.startupName} (managed by ${params.firmName})` : params.firmName;
  const acceptUrl = `${appBaseUrl(req)}/auth/invite?token=${encodeURIComponent(token)}`;
  const { delivered } = await sendEmail({
    kind: "invite",
    to: email,
    mood: "hello",
    subject: `${params.invitedBy.name} invited you to ${params.startupName ?? params.firmName} on Stakethread`,
    heading: `Join ${params.startupName ?? params.firmName} on Stakethread`,
    text: `${params.invitedBy.name} invited you to join ${where} on Stakethread as ${roleLabel(params.role)}.\n\nThe invitation works for 7 days. Use this email address (${email}) when you sign in or create your account.`,
    action: { label: "Accept invitation", url: acceptUrl },
  });
  return { invitation: invitation!, delivered, acceptUrl };
}

/** Looks up a pending, unexpired invitation by its emailed token. */
export async function findPendingInvitation(token: string) {
  if (!token || token.length < 20 || token.length > 200) return null;
  const db = await getDb();
  const [row] = await db
    .select({ i: schema.invitations, f: schema.firms, s: schema.startups })
    .from(schema.invitations)
    .innerJoin(schema.firms, eq(schema.firms.id, schema.invitations.firmId))
    .leftJoin(schema.startups, eq(schema.startups.id, schema.invitations.startupId))
    .where(
      and(
        eq(schema.invitations.tokenHash, hashToken(token)),
        isNull(schema.invitations.acceptedAt),
        isNull(schema.invitations.revokedAt),
        gt(schema.invitations.expiresAt, new Date()),
      ),
    )
    .limit(1);
  if (!row || row.f.deletedAt) return null;
  return row;
}

/** Shows a masked email so a leaked link doesn't reveal the full address. */
export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return email;
  return `${local.slice(0, 2)}${"•".repeat(Math.max(1, local.length - 2))}@${domain}`;
}

/**
 * Accepts an invitation for a signed-in user. The user's email must match the invited address.
 * Never lowers an existing organisation role, and never creates a second owner.
 */
export async function acceptInvitation(
  token: string,
  user: { id: string; email: string },
): Promise<{ ok: true; firmId: string; startupId: string | null } | { ok: false; error: string; status: number }> {
  const found = await findPendingInvitation(token);
  if (!found) return { ok: false, status: 404, error: "This invitation link is invalid or has expired. Ask for a new one." };
  const inv = found.i;
  if (inv.email !== user.email.trim().toLowerCase()) {
    return { ok: false, status: 403, error: `This invitation was sent to ${maskEmail(inv.email)}. Sign in with that email to accept it.` };
  }
  const db = await getDb();
  const [claimed] = await db
    .update(schema.invitations)
    .set({ acceptedAt: new Date() })
    .where(and(eq(schema.invitations.id, inv.id), isNull(schema.invitations.acceptedAt)))
    .returning();
  if (!claimed) return { ok: false, status: 409, error: "This invitation was already used." };

  if (inv.startupId) {
    if (!isCompanyRole(inv.role)) return { ok: false, status: 400, error: "Invalid invitation." };
    const [existing] = await db
      .select()
      .from(schema.companyMemberships)
      .where(and(eq(schema.companyMemberships.startupId, inv.startupId), eq(schema.companyMemberships.userId, user.id)))
      .limit(1);
    if (existing) {
      await db
        .update(schema.companyMemberships)
        .set({ role: inv.role, holderName: inv.holderName ?? existing.holderName, updatedAt: new Date() })
        .where(eq(schema.companyMemberships.id, existing.id));
    } else {
      await db.insert(schema.companyMemberships).values({
        startupId: inv.startupId,
        userId: user.id,
        role: inv.role,
        holderName: inv.holderName,
        invitedBy: inv.invitedBy,
      });
    }
  } else {
    if (!isOrgRole(inv.role) || inv.role === "owner") return { ok: false, status: 400, error: "Invalid invitation." };
    const [existing] = await db
      .select()
      .from(schema.orgMemberships)
      .where(and(eq(schema.orgMemberships.firmId, inv.firmId), eq(schema.orgMemberships.userId, user.id)))
      .limit(1);
    if (!existing) {
      await db
        .insert(schema.orgMemberships)
        .values({ firmId: inv.firmId, userId: user.id, role: inv.role, invitedBy: inv.invitedBy });
    }
  }
  await db
    .update(schema.workspaceUsers)
    // The inviter can hold this link too, so using it doesn't prove the mailbox: verification stays separate.
    .set({ activeFirmId: inv.firmId, updatedAt: new Date() })
    .where(eq(schema.workspaceUsers.id, user.id));
  return { ok: true, firmId: inv.firmId, startupId: inv.startupId };
}
