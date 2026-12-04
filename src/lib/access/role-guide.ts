import {
  canUseArea,
  COMPANY_ROLE_LABELS,
  COMPANY_ROLES,
  companyPermissions,
  hasAnyPermission,
  ORG_ROLE_LABELS,
  ORG_ROLES,
  orgPermissions,
  type Permission,
} from "./rbac";

/**
 * Plain-language access guide, computed from the same permission matrix the server enforces, so the
 * settings page can never drift from what the API actually allows.
 */

export type Level = "manage" | "edit" | "view" | "own" | "none";

export interface Capability {
  key: string;
  label: string;
  level: (p: ReadonlySet<Permission>) => Level;
}

const rw = (read: Permission[], write: Permission[], manage?: Permission[]) => (p: ReadonlySet<Permission>): Level =>
  manage && hasAnyPermission(p, manage) ? "manage" : hasAnyPermission(p, write) ? "edit" : hasAnyPermission(p, read) ? "view" : "none";

export const CAPABILITIES: Capability[] = [
  {
    key: "captable",
    label: "Cap table and shareholders",
    level: (p) => (p.has("captable:write") ? "edit" : p.has("captable:read") ? "view" : p.has("holdings:read_own") ? "own" : "none"),
  },
  { key: "board", label: "Board meetings, resolutions, registers", level: (p) => (canUseArea(p, "secretarial", "write") ? "edit" : canUseArea(p, "secretarial") ? "view" : "none") },
  { key: "filings", label: "ROC and tax filings", level: rw(["filings:read"], ["filings:write"]) },
  { key: "compliance", label: "Compliance calendar", level: rw(["compliance:read", "ops:read"], ["compliance:manage", "secretarial:write"]) },
  { key: "hr", label: "Employees, payroll, offer letters", level: (p) => (canUseArea(p, "hr", "write") ? "edit" : canUseArea(p, "hr") ? "view" : "none") },
  { key: "finance", label: "Contractor payouts and earlier books (read-only)", level: (p) => (canUseArea(p, "finance", "write") ? "edit" : canUseArea(p, "finance") ? "view" : "none") },
  { key: "legal", label: "Contracts, NDAs and legal papers", level: (p) => (canUseArea(p, "legal", "write") ? "edit" : canUseArea(p, "legal") ? "view" : "none") },
  { key: "documents", label: "Document vault and data room", level: rw(["documents:read"], ["documents:write"], ["documents:delete"]) },
  { key: "brand", label: "Letterhead, seal and org chart", level: (p) => (hasAnyPermission(p, ["ops:write", "secretarial:write"]) ? "edit" : "none") },
  { key: "audit", label: "Audit trail", level: rw(["audit:read"], []) },
  { key: "people", label: "Invite people and change roles", level: rw(["members:read"], ["members:invite"], ["members:manage"]) },
  { key: "billing", label: "Plan and billing", level: rw(["billing:read"], [], ["billing:manage"]) },
];

export interface RoleGuideEntry {
  role: string;
  label: string;
  description: string;
  scope: "organisation" | "company";
  /** Who this role is for, in a few words. */
  audience: string;
  levels: Record<string, Level>;
}

const AUDIENCE: Record<string, string> = {
  owner: "Founder or managing partner",
  admin: "Co-founder, COO, office manager",
  professional: "CA / CS working on client companies",
  company_secretary: "In-house company secretary",
  finance: "Accountant, finance manager",
  hr: "HR manager, people ops",
  legal: "In-house counsel, legal associate",
  billing_admin: "Whoever pays the bill",
  viewer: "Advisor or board observer",
  company_admin: "Runs one company's records",
  founder: "Founder or director of one company",
  client_user: "A CA/CS firm's client",
  investor: "Shareholder or debenture holder",
  employee: "Employee with ESOPs",
  auditor: "Statutory or internal auditor",
};

const OPS_ONLY = new Set(["board", "hr", "finance", "legal", "brand"]);

export function roleGuide(): RoleGuideEntry[] {
  const make = (role: string, scope: "organisation" | "company", perms: ReadonlySet<Permission>, meta: { label: string; description: string }) => ({
    role,
    label: meta.label,
    description: meta.description,
    scope,
    audience: AUDIENCE[role] ?? "",
    // Company-level roles open that company's equity, filings and documents; the operations areas
    // (board work, HR, finance, legal, brand) are organisation-level, so we never show them as available.
    levels: Object.fromEntries(CAPABILITIES.map((c) => [c.key, scope === "company" && OPS_ONLY.has(c.key) ? "none" : c.level(perms)])),
  });
  return [
    ...ORG_ROLES.map((r) => make(r, "organisation", orgPermissions(r), ORG_ROLE_LABELS[r])),
    ...COMPANY_ROLES.map((r) => make(r, "company", companyPermissions(r), COMPANY_ROLE_LABELS[r])),
  ];
}

export const LEVEL_LABEL: Record<Level, string> = { manage: "Full control", edit: "Edit", view: "View", own: "Own only", none: "No access" };
