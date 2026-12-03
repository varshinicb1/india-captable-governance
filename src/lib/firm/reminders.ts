import { getUserMemberships } from "@/lib/access/accounts";
import { companyPermissions, isCompanyRole } from "@/lib/access/rbac";
import { listOpenRequestsForCompanies } from "./store";

/**
 * Open document requests for the companies a client user belongs to, as dated items for the daily
 * reminder sweep (one reminder when it enters the lead window, the day before, and when it goes late).
 * Firm staff are not included: they see these on the Practice page.
 */
export async function collectRequestDeadlines(userId: string): Promise<
  Array<{ id: string; company: string; title: string; dueDate: string; cost: string | null; url: string }>
> {
  const memberships = await getUserMemberships(userId);
  const ids = memberships.companies
    .filter((c) => isCompanyRole(c.role) && companyPermissions(c.role).has("documents:write"))
    .map((c) => c.startupId)
    .slice(0, 25);
  if (ids.length === 0) return [];
  const rows = await listOpenRequestsForCompanies(ids);
  return rows.map((r) => ({
    id: `docreq:${r.id}`,
    company: r.companyName,
    title: `Your CA/CS asked for: ${r.title}`,
    dueDate: r.dueDate,
    cost: null,
    url: `/requests?company=${encodeURIComponent(r.slug)}`,
  }));
}
