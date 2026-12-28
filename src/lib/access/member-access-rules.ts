import { expandOpsPermissions, isPermission, OPS_AREAS, orgPermissions, type OrgRole, type Permission } from "./rbac";

/**
 * Pure rules for per-member access (safe to import in client components). Storage is in member-access.ts.
 */

export interface MemberAccess {
  firmId: string;
  userId: string;
  granted: Permission[];
  revoked: Permission[];
  /** null = every company in the organisation. */
  companyIds: string[] | null;
  updatedBy: string;
  updatedAt: string | null;
}

/** Permissions nobody can hand to a non-owner, whatever their own role. */
export const NEVER_GRANTABLE: ReadonlySet<Permission> = new Set<Permission>(["org:delete", "org:transfer"]);

/** Permission groups shown on the team screen, in plain words. */
export const PERMISSION_GROUPS: { id: string; label: string; perms: { perm: Permission; label: string }[] }[] = [
  {
    id: "captable",
    label: "Cap table and equity",
    perms: [
      { perm: "captable:read", label: "See the cap table" },
      { perm: "captable:write", label: "Change the cap table" },
    ],
  },
  {
    id: "compliance",
    label: "Compliance and filings",
    perms: [
      { perm: "compliance:read", label: "See the compliance calendar" },
      { perm: "compliance:manage", label: "Assign and manage compliance" },
      { perm: "filings:read", label: "See filings" },
      { perm: "filings:write", label: "Prepare and mark filings" },
      { perm: "secretarial:read", label: "See board and secretarial records" },
      { perm: "secretarial:write", label: "Edit board and secretarial records" },
    ],
  },
  {
    id: "documents",
    label: "Documents and drafts",
    perms: [
      { perm: "documents:read", label: "See documents" },
      { perm: "documents:write", label: "Upload and generate documents" },
      { perm: "documents:delete", label: "Delete documents" },
      { perm: "drafts:read", label: "See drafts" },
      { perm: "drafts:write", label: "Write drafts" },
      { perm: "drafts:review", label: "Approve drafts" },
      { perm: "links:manage", label: "Share links with investors" },
    ],
  },
  {
    id: "operations",
    label: "Operations",
    perms: [
      { perm: "hr:read", label: "See HR and payroll" },
      { perm: "hr:write", label: "Edit HR and payroll" },
      { perm: "finance:read", label: "See finance" },
      { perm: "finance:write", label: "Edit finance" },
      { perm: "legal:read", label: "See legal" },
      { perm: "legal:write", label: "Edit legal" },
    ],
  },
  {
    id: "admin",
    label: "Team, billing and audit",
    perms: [
      { perm: "audit:read", label: "See the audit trail" },
      { perm: "members:read", label: "See team members" },
      { perm: "members:invite", label: "Invite team members" },
      { perm: "members:manage", label: "Change members' access" },
      { perm: "billing:read", label: "See billing" },
      { perm: "billing:manage", label: "Change the plan and pay" },
      { perm: "company:create", label: "Add companies" },
      { perm: "company:update", label: "Edit company details" },
      { perm: "company:delete", label: "Delete companies" },
    ],
  },
];

/** Pure: a role's permissions after the member's overrides. Owners ignore overrides. */
export function applyMemberAccess(role: OrgRole | null, access: Pick<MemberAccess, "granted" | "revoked"> | null | undefined): Set<Permission> {
  const perms = orgPermissions(role);
  if (!role || role === "owner" || !access) return perms;
  for (const p of expandOpsPermissions(access.granted)) if (!NEVER_GRANTABLE.has(p)) perms.add(p);
  for (const p of expandOpsPermissions(access.revoked)) perms.delete(p);
  // Someone who can't see an area can't change it either.
  for (const area of OPS_AREAS) if (!perms.has(`${area}:read`)) perms.delete(`${area}:write`);
  return perms;
}

/** Pure: whether this member may work on this company of the organisation. */
export function memberMayOpenCompany(role: OrgRole | null, access: Pick<MemberAccess, "companyIds"> | null | undefined, startupId: string): boolean {
  if (!role) return false;
  if (role === "owner" || !access || access.companyIds === null) return true;
  return access.companyIds.includes(startupId);
}

/**
 * Pure: permissions someone would hand over with a role although they were taken away from them. A person
 * whose HR access was removed can't invite an HR manager, or promote somebody into the role.
 */
export function permissionsNotTheirs(granterRole: OrgRole | null, granterPerms: ReadonlySet<Permission>, targetPerms: ReadonlySet<Permission>): Permission[] {
  return [...orgPermissions(granterRole)].filter((p) => !granterPerms.has(p) && targetPerms.has(p));
}

export type AccessChangeError = { ok: false; error: string };

/**
 * Pure: checks and normalises an access change. The granter may only grant permissions they hold
 * themselves (and never NEVER_GRANTABLE ones), and the company list must be this organisation's.
 */
export function validateAccessChange(input: {
  granterPerms: ReadonlySet<Permission>;
  targetRole: OrgRole;
  granted: string[];
  revoked: string[];
  companyIds: string[] | null;
  firmCompanyIds: ReadonlySet<string>;
}): { ok: true; granted: Permission[]; revoked: Permission[]; companyIds: string[] | null } | AccessChangeError {
  if (input.targetRole === "owner") return { ok: false, error: "Owners always have full access." };
  const unknown = [...input.granted, ...input.revoked].find((p) => !isPermission(p));
  if (unknown) return { ok: false, error: `Unknown permission: ${unknown}` };
  const rolePerms = orgPermissions(input.targetRole);
  // Grants that the role already has are dropped; revocations of things the role lacks are dropped.
  const granted = [...new Set(input.granted as Permission[])].filter((p) => !rolePerms.has(p));
  const revoked = [...new Set(input.revoked as Permission[])].filter((p) => rolePerms.has(p));
  const blocked = [...expandOpsPermissions(granted)].find((p) => NEVER_GRANTABLE.has(p) || !input.granterPerms.has(p));
  if (blocked) return { ok: false, error: `You can't give a permission you don't have yourself (${blocked}).` };
  if (granted.some((p) => revoked.includes(p))) return { ok: false, error: "A permission can't be both added and removed." };
  let companyIds: string[] | null = null;
  if (input.companyIds !== null) {
    companyIds = [...new Set(input.companyIds)];
    const foreign = companyIds.find((id) => !input.firmCompanyIds.has(id));
    if (foreign) return { ok: false, error: "One of those companies isn't in this organisation." };
  }
  return { ok: true, granted, revoked, companyIds };
}
