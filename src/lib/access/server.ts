import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { SESSION_COOKIE_NAME } from "@/lib/security/auth";
import { enforceOrgPolicy, POLICY_HEADER } from "@/lib/security/org-policy";
import type { InvestorLink } from "@/lib/investor/access";
import { openInvestorLinks } from "@/lib/investor/guard";
import type { CompanyLetterhead } from "@/lib/ops/store";
import { getDataScope, listAccessibleStartupIds as listStartupIds } from "./accounts";
import { requireDataSession, requirePermission, requireSession, type AccessContext } from "./guard";
import { listCompaniesForUser, requireOpsAccess } from "./ops-guard";
import type { OpsArea, Permission } from "./rbac";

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
    // Employees and investors invited to one company have no operations workspace: send them to their equity portal.
    const s = await requireSession(req);
    if (s.ok && s.ctx.memberships.orgs.length === 0) {
      // Investors (and investor accounts with no company linked yet) get the investor view; option holders, My equity.
      if (s.ctx.user.role === "investor" || s.ctx.memberships.companies.some((c) => c.role === "investor")) redirect("/investor");
      if (s.ctx.memberships.companies.some((c) => c.holderName?.trim())) redirect("/me");
    }
    // In the organisation but the role doesn't cover this area (a Viewer opening payroll): say so, not "page not found".
    if (s.ok && s.ctx.memberships.orgs.length > 0 && area && g.response.status === 403) redirect(`/no-access?area=${area}`);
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
