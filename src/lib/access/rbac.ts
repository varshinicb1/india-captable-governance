/**
 * Role-based access control for Stakethread.
 *
 * Two scopes:
 *  - Organisation (a CA/CS practice, or a startup's own workspace) — stored in `org_memberships`.
 *    An organisation role applies to every company the organisation manages.
 *  - Company (a single startup) — stored in `company_memberships`. Used for founders, investors,
 *    employees, auditors and company admins who should only ever see that one company.
 *
 * This module is pure (no I/O) so the matrix can be unit-tested and reused by other modules
 * (billing, files) without pulling in the database.
 */

export const ORG_ROLES = [
  "owner",
  "admin",
  "professional",
  "company_secretary",
  "finance",
  "hr",
  "legal",
  "billing_admin",
  "viewer",
] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export const COMPANY_ROLES = ["company_admin", "founder", "client_user", "investor", "employee", "auditor"] as const;
export type CompanyRole = (typeof COMPANY_ROLES)[number];

export const PERMISSIONS = [
  "org:read",
  "org:update",
  "org:delete",
  "org:transfer",
  "members:read",
  "members:invite",
  "members:manage",
  "billing:read",
  "billing:manage",
  "company:create",
  "company:read",
  "company:update",
  "company:delete",
  "captable:read",
  "captable:write",
  "holdings:read_own",
  "drafts:read",
  "drafts:write",
  "drafts:review",
  "documents:read",
  "documents:write",
  "documents:delete",
  "links:manage",
  "filings:read",
  "filings:write",
  "audit:read",
  "compliance:read",
  "compliance:manage",
  /** Every company-operations area (HR, finance, legal, secretarial, brand). */
  "ops:read",
  "ops:write",
  /** One operations area each, for team members who should only see their own department. */
  "hr:read",
  "hr:write",
  "finance:read",
  "finance:write",
  "legal:read",
  "legal:write",
  "secretarial:read",
  "secretarial:write",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ALL = new Set<Permission>(PERMISSIONS);
const without = (...drop: Permission[]) => new Set<Permission>(PERMISSIONS.filter((p) => !drop.includes(p)));

const ORG_MATRIX: Record<OrgRole, ReadonlySet<Permission>> = {
  owner: ALL,
  admin: without("org:delete", "org:transfer", "billing:manage"),
  professional: new Set<Permission>([
    "org:read",
    "members:read",
    "company:create",
    "company:read",
    "company:update",
    "captable:read",
    "captable:write",
    "holdings:read_own",
    "drafts:read",
    "drafts:write",
    "drafts:review",
    "documents:read",
    "documents:write",
    "links:manage",
    "filings:read",
    "filings:write",
    "audit:read",
    "compliance:read",
    "ops:read",
    "ops:write",
  ]),
  company_secretary: new Set<Permission>([
    "org:read",
    "members:read",
    "company:read",
    "company:update",
    "captable:read",
    "captable:write",
    "holdings:read_own",
    "drafts:read",
    "drafts:write",
    "documents:read",
    "documents:write",
    "filings:read",
    "filings:write",
    "audit:read",
    "compliance:read",
    "compliance:manage",
    "secretarial:read",
    "secretarial:write",
    "legal:read",
    "legal:write",
  ]),
  finance: new Set<Permission>([
    "org:read",
    "members:read",
    "billing:read",
    "company:read",
    "captable:read",
    "holdings:read_own",
    "documents:read",
    "filings:read",
    "compliance:read",
    "finance:read",
    "finance:write",
  ]),
  hr: new Set<Permission>([
    "org:read",
    "members:read",
    "company:read",
    "holdings:read_own",
    "documents:read",
    "compliance:read",
    "hr:read",
    "hr:write",
  ]),
  legal: new Set<Permission>([
    "org:read",
    "members:read",
    "company:read",
    "holdings:read_own",
    "drafts:read",
    "drafts:write",
    "documents:read",
    "documents:write",
    "compliance:read",
    "legal:read",
    "legal:write",
  ]),
  billing_admin: new Set<Permission>(["org:read", "members:read", "billing:read", "billing:manage"]),
  viewer: new Set<Permission>([
    "org:read",
    "company:read",
    "captable:read",
    "holdings:read_own",
    "drafts:read",
    "documents:read",
    "filings:read",
    "compliance:read",
    // Board work and contracts, but not salaries, PAN/bank details of staff or the books: a read-only seat
    // (an advisor, a junior) should not see payroll by default. Give HR or Finance access per person instead.
    "secretarial:read",
    "legal:read",
  ]),
};

const COMPANY_MATRIX: Record<CompanyRole, ReadonlySet<Permission>> = {
  company_admin: new Set<Permission>([
    "members:read",
    "members:invite",
    "members:manage",
    "company:read",
    "company:update",
    "captable:read",
    "captable:write",
    "holdings:read_own",
    "drafts:read",
    "drafts:write",
    "documents:read",
    "documents:write",
    "documents:delete",
    "links:manage",
    "filings:read",
    "filings:write",
    "audit:read",
    "compliance:read",
    "ops:read",
    "ops:write",
  ]),
  founder: new Set<Permission>([
    "members:read",
    "company:read",
    "captable:read",
    "captable:write",
    "holdings:read_own",
    "drafts:read",
    "drafts:write",
    "documents:read",
    "documents:write",
    "links:manage",
    "filings:read",
    "audit:read",
    "compliance:read",
    "ops:read",
    "ops:write",
  ]),
  client_user: new Set<Permission>([
    "company:read",
    "captable:read",
    "holdings:read_own",
    "drafts:read",
    "documents:read",
    "documents:write",
    "filings:read",
    "compliance:read",
  ]),
  // Investors (shareholders and debenture holders) never get the company workspace: no full cap table (it holds
  // PAN and addresses), no vault, no filings. They use the investor view (src/lib/investor), which shows their own
  // holdings and certificates, a names-and-holdings cap table when the company allows it, and what the company shares.
  investor: new Set<Permission>(["company:read", "holdings:read_own"]),
  employee: new Set<Permission>(["company:read", "holdings:read_own"]),
  auditor: new Set<Permission>([
    "company:read",
    "captable:read",
    "holdings:read_own",
    "drafts:read",
    "documents:read",
    "filings:read",
    "audit:read",
    "compliance:read",
    "ops:read",
  ]),
};

/** Permissions that only make sense at organisation level; a company role can never grant them. */
const ORG_ONLY: ReadonlySet<Permission> = new Set<Permission>([
  "org:update",
  "org:delete",
  "org:transfer",
  "billing:read",
  "billing:manage",
  "company:create",
  "company:delete",
  "drafts:review",
  "compliance:manage",
]);

export function isOrgRole(v: unknown): v is OrgRole {
  return typeof v === "string" && (ORG_ROLES as readonly string[]).includes(v);
}

export function isCompanyRole(v: unknown): v is CompanyRole {
  return typeof v === "string" && (COMPANY_ROLES as readonly string[]).includes(v);
}

export function isPermission(v: unknown): v is Permission {
  return typeof v === "string" && (PERMISSIONS as readonly string[]).includes(v);
}

/**
 * The all-areas permission stands for every area's own permission. Each area is then checked by its own
 * permission alone, so taking one area away from a member works whatever their role.
 */
export function expandOpsPermissions(perms: Iterable<Permission>): Set<Permission> {
  const out = new Set(perms);
  for (const area of OPS_AREAS) {
    if (out.has("ops:read")) out.add(`${area}:read`);
    if (out.has("ops:write")) out.add(`${area}:write`);
  }
  return out;
}

export function orgPermissions(role: OrgRole | null | undefined): Set<Permission> {
  return role && isOrgRole(role) ? expandOpsPermissions(ORG_MATRIX[role]) : new Set();
}

export function companyPermissions(role: CompanyRole | null | undefined): Set<Permission> {
  if (!role || !isCompanyRole(role)) return new Set();
  return expandOpsPermissions([...COMPANY_MATRIX[role]].filter((p) => !ORG_ONLY.has(p)));
}

/** Effective permissions on one company = organisation role (if the company belongs to that org) ∪ company role. */
export function effectivePermissions(input: {
  orgRole?: OrgRole | null;
  companyRole?: CompanyRole | null;
}): Set<Permission> {
  const out = orgPermissions(input.orgRole ?? null);
  for (const p of companyPermissions(input.companyRole ?? null)) out.add(p);
  return out;
}

/** True when the set holds at least one of `options`. */
export function hasAnyPermission(perms: ReadonlySet<Permission>, options: Permission[]): boolean {
  return options.some((p) => perms.has(p));
}

/** Company-operations areas. A role may work in one area without seeing the others. */
export const OPS_AREAS = ["hr", "finance", "legal", "secretarial"] as const;
export type OpsArea = (typeof OPS_AREAS)[number];

/** The permission that opens an operations area in a mode; with no area, the all-areas permission. */
export function opsAreaPermissions(mode: "read" | "write", area?: OpsArea | null): Permission[] {
  return [area ? `${area}:${mode}` : `ops:${mode}`];
}

/** Vault documents are filed as HR, company-secretarial or legal papers; each belongs to one area. */
export function docCategoryArea(category: string): OpsArea {
  return category === "hr" ? "hr" : category === "cs" ? "secretarial" : "legal";
}

/** True when these permissions open the area in this mode. */
export function canUseArea(perms: ReadonlySet<Permission>, area: OpsArea, mode: "read" | "write" = "read"): boolean {
  return hasAnyPermission(perms, opsAreaPermissions(mode, area));
}

/** Any operations access at all (used to list the companies a person can open). */
export const ANY_OPS_READ: Permission[] = ["ops:read", "hr:read", "finance:read", "legal:read", "secretarial:read"];

export function hasPermission(perms: ReadonlySet<Permission>, needed: Permission | Permission[]): boolean {
  const list = Array.isArray(needed) ? needed : [needed];
  return list.every((p) => perms.has(p));
}

/** Higher number = more authority. Used to stop people granting roles above their own. */
const ORG_RANK: Record<OrgRole, number> = {
  owner: 100,
  admin: 80,
  professional: 50,
  company_secretary: 50,
  finance: 40,
  hr: 40,
  legal: 40,
  billing_admin: 40,
  viewer: 10,
};
const COMPANY_RANK: Record<CompanyRole, number> = {
  company_admin: 70,
  founder: 60,
  client_user: 40,
  auditor: 30,
  investor: 20,
  employee: 10,
};

/**
 * Whether an actor with `actorRole` may grant, change or revoke `target` at organisation level.
 * Ownership is never granted through invites or role changes — only via ownership transfer.
 */
export function canAssignOrgRole(actorRole: OrgRole | null | undefined, target: OrgRole): boolean {
  if (!actorRole || target === "owner") return false;
  if (actorRole === "owner") return true;
  if (actorRole === "admin") return ORG_RANK[target] < ORG_RANK.admin;
  return false;
}

/** Whether an actor may change or remove a member who currently holds `current`. */
export function canManageOrgMember(actorRole: OrgRole | null | undefined, current: OrgRole): boolean {
  if (!actorRole) return false;
  if (current === "owner") return false; // owners leave only via ownership transfer
  if (actorRole === "owner") return true;
  if (actorRole === "admin") return ORG_RANK[current] < ORG_RANK.admin;
  return false;
}

/**
 * Whether an actor may grant a company-level role. Org owners/admins/professionals manage any company
 * in their organisation; a company admin manages roles at or below their own on that company.
 */
export function canAssignCompanyRole(
  actor: { orgRole?: OrgRole | null; companyRole?: CompanyRole | null },
  target: CompanyRole,
): boolean {
  if (actor.orgRole === "owner" || actor.orgRole === "admin" || actor.orgRole === "professional") return true;
  if (actor.companyRole === "company_admin") return COMPANY_RANK[target] <= COMPANY_RANK.company_admin;
  return false;
}

export const ORG_ROLE_LABELS: Record<OrgRole, { label: string; description: string }> = {
  owner: { label: "Owner", description: "Full control, including billing, ownership transfer and deleting the organisation." },
  admin: { label: "Admin", description: "Manages members, companies and settings. Cannot change billing or delete the organisation." },
  professional: {
    label: "CA / CS professional",
    description: "Works on every client company: cap tables, drafts, filings, documents and reviews.",
  },
  company_secretary: {
    label: "Company secretary",
    description: "Board and shareholder meetings, statutory registers, ROC filings, resolutions and the compliance calendar.",
  },
  finance: {
    label: "Finance",
    description: "Books, invoices, contractor payouts and GST/TDS dates. Can see the cap table but not change it.",
  },
  hr: { label: "HR", description: "Employees, offer letters, payroll and HR policies. Nothing in finance, legal or the cap table." },
  legal: { label: "Legal", description: "Contracts, NDAs and the document vault. No payroll, books or cap table edits." },
  billing_admin: { label: "Billing admin", description: "Manages the subscription, invoices and payment methods only." },
  viewer: { label: "Viewer", description: "Read-only access to every company in the organisation." },
};

export const COMPANY_ROLE_LABELS: Record<CompanyRole, { label: string; description: string }> = {
  company_admin: { label: "Company admin", description: "Manages this company's records, documents and people." },
  founder: { label: "Founder / director", description: "Edits the cap table, drafts and documents for this company." },
  client_user: {
    label: "Client (portal)",
    description: "A CA/CS firm's client. Sees their own company's filings, documents and deadlines and can upload papers.",
  },
  investor: { label: "Investor (shareholder or debenture holder)", description: "Free investor login: own holding and share certificates, your updates and shared reports. Cap table (names and holdings only) as you allow." },
  employee: { label: "Employee / ESOP holder", description: "Sees only their own holdings and grants." },
  auditor: { label: "Auditor", description: "Read-only access to records, filings and the audit trail." },
};
