import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getActiveSessionFromRequest, type SessionPayload } from "@/lib/security/auth";
import { enforceOrgPolicy } from "@/lib/security/org-policy";
import {
  ensureUserHasWorkspace,
  getOrgRole,
  getStartupAccess,
  pickActiveFirmId,
  type StartupRow,
  type UserMemberships,
  type UserRow,
} from "./accounts";
import { applyMemberAccess, getMemberAccess } from "./member-access";
import { hasAnyPermission, hasPermission, type CompanyRole, type OrgRole, type Permission } from "./rbac";

export interface AccessContext {
  session: SessionPayload;
  user: UserRow;
  userId: string;
  email: string;
  name: string;
  /** Organisation the check was made against (the company's organisation for company-scoped checks). */
  firmId: string | null;
  orgRole: OrgRole | null;
  companyRole: CompanyRole | null;
  startup: StartupRow | null;
  /** For investors / ESOP holders: the cap-table holder whose holdings they may see. */
  holderName: string | null;
  permissions: Set<Permission>;
  memberships: UserMemberships;
  /** "Name (role)" for audit entries. */
  actor: string;
  /**
   * Organisation-level checks only: when the primary user limited this member to some companies,
   * the ids they may work on. null = every company in the organisation. Firm-wide lists must filter by it.
   */
  allowedStartupIds: Set<string> | null;
}

export type GuardResult<T> = { ok: true; ctx: T } | { ok: false; response: NextResponse };

export interface AccessScope {
  firmId?: string | null;
  startupId?: string | null;
  startupSlug?: string | null;
}

export interface GuardOptions {
  /** Require a verified email (team management, billing, ownership changes). */
  requireVerifiedEmail?: boolean;
  /** With several permissions: pass when the caller holds any one of them (default: all of them). */
  anyOf?: boolean;
  /** Skip the plan check for writes (only for actions that must work without a plan). */
  skipPlanCheck?: boolean;
}

/**
 * Once the free trial is over and no plan is active, a workspace is read-only: any write
 * permission answers 402 with a pointer to billing. Reads and exports keep working.
 */
async function planBlocksWrite(firmId: string, perm: Permission | Permission[], anyOf = false): Promise<NextResponse | null> {
  const { PLAN_WRITE_PERMISSIONS, checkWritable, getEntitlementsReadOnly, planBlockedResponse } = await import("@/lib/billing/entitlements");
  const perms = Array.isArray(perm) ? perm : [perm];
  // All-of (default): the action writes if any required permission is a write. Any-of: the caller may
  // only be reading, so gate only when every option is a write.
  const writes = anyOf ? perms.every((p) => PLAN_WRITE_PERMISSIONS.has(p)) : perms.some((p) => PLAN_WRITE_PERMISSIONS.has(p));
  if (!writes) return null;
  const block = checkWritable(await getEntitlementsReadOnly(firmId));
  return block ? planBlockedResponse(block) : null;
}

const deny = (status: 401 | 403 | 404, error: string, code: string) =>
  ({ ok: false, response: NextResponse.json({ error, code }, { status, headers: { "cache-control": "no-store" } }) }) as const;

export async function requireSession(
  req: Request,
): Promise<GuardResult<{ session: SessionPayload; user: UserRow; memberships: UserMemberships }>> {
  const session = await getActiveSessionFromRequest(req);
  if (!session) return deny(401, "Please sign in to continue.", "unauthenticated");
  const db = await getDb();
  const [user] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, session.userId)).limit(1);
  if (!user || user.deletedAt) return deny(401, "Please sign in to continue.", "unauthenticated");
  const memberships = await ensureUserHasWorkspace(user);
  return { ok: true, ctx: { session, user, memberships } };
}

/**
 * For reads that span every company a person can open (company list, search, audit trail, live updates).
 * Applies each organisation's sign-in rules: refused when the organisation they are working in blocks this
 * request, otherwise `blockedFirms` names the other organisations whose data must be left out.
 */
export async function requireDataSession(
  req: Request,
): Promise<GuardResult<{ session: SessionPayload; user: UserRow; memberships: UserMemberships; blockedFirms: ReadonlySet<string> }>> {
  const base = await requireSession(req);
  if (!base.ok) return base;
  const { user, memberships } = base.ctx;
  const active = pickActiveFirmId(user, memberships);
  const blockedFirms = new Set<string>();
  for (const firmId of new Set([...memberships.orgs, ...memberships.companies].map((m) => m.firmId))) {
    const block = await enforceOrgPolicy(firmId, user, req);
    if (block && firmId === active) return { ok: false, response: block };
    if (block) blockedFirms.add(firmId);
  }
  return { ok: true, ctx: { ...base.ctx, blockedFirms } };
}

/** Refusal for someone limited to a few companies: they couldn't open the one they add. Null when they may add one. */
export function blockLimitedCreate(ctx: Pick<AccessContext, "allowedStartupIds">): NextResponse | null {
  if (!ctx.allowedStartupIds) return null;
  return deny(403, "Only people who work on every company can add one. Ask an owner or admin to add it.", "limited_companies").response;
}

/**
 * Authenticates the request and checks `perm` (one or several) in the given scope.
 *  - `startupId` / `startupSlug`: checks the user's organisation role on the company's organisation plus any
 *    company-level role. A user with no access at all gets 404 so company existence isn't leaked.
 *  - `firmId`: organisation-level check.
 *  - no scope: the user's active organisation.
 */
export async function requirePermission(
  req: Request,
  perm: Permission | Permission[],
  scope: AccessScope = {},
  options: GuardOptions = {},
): Promise<GuardResult<AccessContext>> {
  const base = await requireSession(req);
  if (!base.ok) return base;
  const { session, user, memberships } = base.ctx;

  if (options.requireVerifiedEmail && !user.emailVerifiedAt) {
    return deny(403, "Verify your email address first. We sent you a link when you signed up.", "email_unverified");
  }

  const allowed = (perms: ReadonlySet<Permission>) =>
    options.anyOf && Array.isArray(perm) ? hasAnyPermission(perms, perm) : hasPermission(perms, perm);

  const common = {
    session,
    user,
    userId: user.id,
    email: user.email,
    name: user.name,
    memberships,
  };

  if (scope.startupId || scope.startupSlug) {
    const access = await getStartupAccess(user.id, { startupId: scope.startupId ?? undefined, startupSlug: scope.startupSlug ?? undefined });
    if (!access) return deny(404, "Company not found.", "not_found");
    if (!allowed(access.permissions)) {
      return deny(403, "Your role doesn't allow this action for this company.", "forbidden");
    }
    const policyBlock = await enforceOrgPolicy(access.startup.firmId, user, req);
    if (policyBlock) return { ok: false, response: policyBlock };
    if (!options.skipPlanCheck) {
      const blocked = await planBlocksWrite(access.startup.firmId, perm, Boolean(options.anyOf));
      if (blocked) return { ok: false, response: blocked };
    }
    const roleLabel = access.orgRole ?? access.companyRole ?? "member";
    return {
      ok: true,
      ctx: {
        ...common,
        firmId: access.startup.firmId,
        orgRole: access.orgRole,
        companyRole: access.companyRole,
        startup: access.startup,
        holderName: access.holderName,
        permissions: access.permissions,
        actor: `${user.name} (${roleLabel})`,
        allowedStartupIds: null,
      },
    };
  }

  const firmId = scope.firmId ?? pickActiveFirmId(user, memberships);
  const orgRole = firmId ? await getOrgRole(user.id, firmId) : null;
  const memberAccess = firmId && orgRole && orgRole !== "owner" ? await getMemberAccess(firmId, user.id) : null;
  const permissions = applyMemberAccess(orgRole, memberAccess);
  if (!firmId || !orgRole) return deny(403, "You're not a member of this organisation.", "forbidden");
  if (!allowed(permissions)) return deny(403, "Your role doesn't allow this action.", "forbidden");
  const policyBlock = await enforceOrgPolicy(firmId, user, req);
  if (policyBlock) return { ok: false, response: policyBlock };
  if (!options.skipPlanCheck) {
    const blocked = await planBlocksWrite(firmId, perm, Boolean(options.anyOf));
    if (blocked) return { ok: false, response: blocked };
  }
  return {
    ok: true,
    ctx: {
      ...common,
      firmId,
      orgRole,
      companyRole: null,
      startup: null,
      holderName: null,
      permissions,
      actor: `${user.name} (${orgRole})`,
      allowedStartupIds: memberAccess?.companyIds ? new Set(memberAccess.companyIds) : null,
    },
  };
}

/** Standard body for a request that re-confirms the password before a sensitive action. */
export function reauthFailed(): NextResponse {
  return NextResponse.json({ error: "Your password is incorrect.", code: "reauth_failed" }, { status: 403 });
}
