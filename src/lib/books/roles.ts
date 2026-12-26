import type { CompanyRole, OrgRole, Permission } from "@/lib/access/rbac";

export type PassRole = "owner" | "accountant" | "staff";

/**
 * Which role a person's MyCA pass carries, or null for no pass. This is the contract's table: a role that isn't in it
 * gets nothing. `revoked` is the person's member rule; hiding finance stops the pass (owners ignore member rules).
 */
export function booksRole(p: {
  orgRole: OrgRole | null;
  companyRole: CompanyRole | null;
  revoked: readonly Permission[];
  /** A professional leads or reviews this company, or was given it by name in their member rules. */
  assigned: boolean;
}): PassRole | null {
  if (p.orgRole === "owner") return "owner";
  if (p.revoked.includes("finance:read") || p.revoked.includes("ops:read")) return null;
  if (p.orgRole === "admin" || p.companyRole === "company_admin" || p.companyRole === "founder") return "owner";
  if (p.orgRole === "professional" && p.assigned) return "accountant";
  if (p.orgRole === "finance") return "staff";
  return null;
}
