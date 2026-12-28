import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { SESSION_COOKIE_NAME } from "@/lib/security/auth";
import { enforceOrgPolicy, POLICY_HEADER } from "@/lib/security/org-policy";
import type { InvestorLink } from "@/lib/investor/access";
import { openInvestorLinks } from "@/lib/investor/guard";
import type { CompanyLetterhead } from "@/lib/ops/store";
import { getDataScope, listAccessibleStartupIds as listStartupIds, pickActiveFirmId } from "./accounts";
import { requireDataSession, requirePermission, requireSession, type AccessContext } from "./guard";
import { companySeatHome } from "./landing";
import { listCompaniesForUser, listOpsCompanyIdsForUser, requireOpsAccess } from "./ops-guard";
import { applyMemberAccess, getMemberAccess } from "./member-access";
import { ANY_OPS_READ, hasAnyPermission, type OpsArea, type Permission } from "./rbac";

/**
 * Server components can't receive a Request, so we rebuild a minimal one from the incoming cookies and
 * reuse exactly the same guards as the API routes. One code path for authorization.
 */
async function internalRequest(): Promise<Request> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value ?? "";
  const h = await headers();
  return new Request("http://internal.local/", {
    headers: {
      cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
      "user-agent": h.get("user-agent") ?? "",
      // Organisation IP allowlists need the caller's address (set by Cloudflare, not the client).
      ...(h.get("cf-connecting-ip") ? { "cf-connecting-ip": h.get("cf-connecting-ip")! } : {}),
      ...(!h.get("cf-connecting-ip") && h.get("x-forwarded-for") ? { "x-forwarded-for": h.get("x-forwarded-for")! } : {}),
    },
  });
}

/** Organisation policy blocks get a page that says why, instead of a bare 404. */
function policyRedirect(res: Response): void {
  const v = res.headers.get(POLICY_HEADER);
  if (v) redirect(`/account?policy=${encodeURIComponent(v)}`);
}

function toAuth(path: string): never {
  redirect(`/auth?next=${encodeURIComponent(path)}`);
}

/** Signed-in user or redirect to sign-in. */
export async function requirePageSession(path: string) {
  const g = await requireSession(await internalRequest());
  if (!g.ok) toAuth(path);
  return g.ctx;
}

/** Signed-in user who also meets the sign-in rules of the organisation they are working in. For pages about that organisation. */
export async function requirePageOrgSession(path: string) {
  const g = await requireDataSession(await internalRequest());
  if (!g.ok) {
    policyRedirect(g.response);
    toAuth(path);
  }
  return g.ctx;
}

/** Sends the visitor to a page that says why when this organisation's sign-in rules block them. */
export async function enforcePageFirmPolicy(firmId: string, user: { mfaEnabled: boolean }): Promise<void> {
  const block = await enforceOrgPolicy(firmId, user, await internalRequest());
  if (block) policyRedirect(block);
}

/** The investor links this visit may open; says why when the companies' sign-in rules block all of them. */
export async function openPageInvestorLinks(user: { mfaEnabled: boolean }, links: InvestorLink[]): Promise<InvestorLink[]> {
  const r = await openInvestorLinks(await internalRequest(), user, links);
  if (r.block) policyRedirect(r.block);
  return r.links;
}

/** Signed-in user, or null for public pages that adapt to sign-in state. */
export async function getPageSession() {
  const g = await requireSession(await internalRequest());
  return g.ok ? g.ctx : null;
}

/** Company page access: redirects to sign-in, or 404s when the user can't see the company. */
export async function requirePageStartupAccess(slug: string, perm: Permission, path: string): Promise<AccessContext> {
  const req = await internalRequest();
  const g = await requirePermission(req, perm, { startupSlug: slug });
  if (!g.ok) {
    if (g.response.status === 401) toAuth(path);
    policyRedirect(g.response);
    notFound();
  }
  return g.ctx;
}

/** Ops pages: resolves the requested (or default) ops company and the list the user may switch between. */
export async function requirePageOpsAccess(
  company: string | null | undefined,
  path: string,
  area?: OpsArea | null,
): Promise<{ ctx: AccessContext; companyId: string; companies: CompanyLetterhead[] }> {
  const req = await internalRequest();
  const g = await requireOpsAccess(req, "read", company ?? null, area);
  if (!g.ok) {
    if (g.response.status === 401) toAuth(path);
    policyRedirect(g.response);
    // People invited to one company have no operations workspace there: send them to the page made for their seat.
    // That includes someone with their own firm who just joined another firm's company.
    const s = await requireSession(req);
    if (s.ok) {
      const { user, memberships } = s.ctx;
      const activeFirmId = pickActiveFirmId(user, memberships);
      const home = memberships.orgs.some((o) => o.firmId === activeFirmId) ? null : companySeatHome(user.role, memberships, activeFirmId);
      if (home) redirect(home);
      // Someone who only looks after the bill has no company pages at all, so their start is billing.
      const org = memberships.orgs.find((o) => o.firmId === activeFirmId);
      const perms = org ? applyMemberAccess(org.role, org.role === "owner" ? null : await getMemberAccess(org.firmId, user.id)) : null;
      if (perms?.has("billing:read") && !hasAnyPermission(perms, ANY_OPS_READ)) redirect("/billing");
    }
    // In the organisation but the role doesn't cover this area (a Viewer opening payroll): say so, not "page not found".
    // The same goes for a company named in the address, as long as it is one they can open.
    const theirs = s.ok && company && area ? (await listOpsCompanyIdsForUser({ memberships: s.ctx.memberships, userId: s.ctx.user.id })).has(company) : false;
    if (s.ok && s.ctx.memberships.orgs.length > 0 && area && (g.response.status === 403 || theirs)) redirect(`/no-access?area=${area}`);
    notFound();
  }
  return { ctx: g.ctx, companyId: g.ctx.companyId, companies: await listCompaniesForUser(g.ctx) };
}

/** Scope for portfolio-wide pages (compliance, portal, filings, import). */
export async function requirePageDataScope(path: string, perm: Permission = "company:read") {
  const g = await requireDataSession(await internalRequest());
  if (!g.ok) {
    policyRedirect(g.response);
    toAuth(path);
  }
  return { ctx: g.ctx, scope: await getDataScope(g.ctx.user.id, perm, g.ctx.blockedFirms) };
}

/** Companies the signed-in user can open, leaving out organisations whose sign-in rules this visit doesn't meet. */
export async function listVisibleStartupIds(perm: Permission = "company:read"): Promise<Set<string>> {
  const g = await requireDataSession(await internalRequest());
  return g.ok ? listStartupIds(g.ctx.user.id, perm, g.ctx.blockedFirms) : new Set();
}
