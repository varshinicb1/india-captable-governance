import { listBooksAccess } from "@/lib/books/access";
import type { NavContext } from "@/lib/nav-extra";
import { pickActiveFirmId, type UserMemberships } from "./accounts";
import { applyMemberAccess, getMemberAccess } from "./member-access";
import { companyPermissions } from "./rbac";

/**
 * What the menus need to know about the signed-in person. The layout and /api/auth/me both use it, so the menu is
 * right from the first paint and stays the same after. Pages still check access themselves.
 */
export async function navContextFor(user: { id: string; role: string; activeFirmId: string | null }, memberships: UserMemberships): Promise<NavContext> {
  const { orgs, companies } = memberships;
  const org = orgs.find((o) => o.firmId === pickActiveFirmId(user, memberships)) ?? null;
  const perms = org ? applyMemberAccess(org.role, org.role === "owner" ? null : await getMemberAccess(org.firmId, user.id)) : new Set<never>();
  const roles = companies.map((c) => c.role);
  return {
    orgKind: org?.firmKind ?? null,
    hasCompany: companies.length > 0,
    companyOnly: orgs.length === 0 && (companies.length > 0 || user.role === "investor"),
    investor: user.role === "investor" || roles.includes("investor"),
    holder: roles.includes("employee"),
    // A problem with books must never break the session check.
    books: (await listBooksAccess(user.id).catch(() => [])).map((b) => b.slug),
    perms: [...perms],
    seats: companies.map((c) => ({ slug: c.startupSlug, own: orgs.some((o) => o.firmId === c.firmId), perms: [...companyPermissions(c.role)] })),
  };
}
