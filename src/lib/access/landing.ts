import type { UserMemberships } from "./accounts";
import { companyPermissions } from "./rbac";

/**
 * Where someone invited to single companies starts, because Today belongs to an organisation's own team.
 * The company they are working in now (the one they joined last) comes first. Null when no page fits.
 */
export function companySeatHome(accountRole: string, memberships: Pick<UserMemberships, "companies">, activeFirmId: string | null): string | null {
  const here = memberships.companies.filter((c) => c.firmId === activeFirmId);
  const seats = here.length > 0 ? here : memberships.companies;
  // Founders, company admins, clients and auditors read the cap table, so they get the company itself.
  const company = seats.find((c) => companyPermissions(c.role).has("captable:read"));
  if (company) return `/startups/${company.startupSlug}`;
  // Investors (and investor accounts with no company linked yet) get the investor view; option holders, My equity.
  if (accountRole === "investor" || seats.some((c) => c.role === "investor")) return "/investor";
  if (seats.some((c) => c.holderName?.trim())) return "/me";
  return null;
}
