import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getUserMemberships } from "@/lib/access/accounts";
import { serverError } from "@/lib/access/http";
import { listOpsCompanyIdsForUser } from "@/lib/access/ops-guard";
import { capTable, companyView, deadlines, findCompany, listCompanies, shareLedger } from "@/lib/agent/data";
import { openApiResponse } from "@/lib/agent/openapi";
import { apiError, apiJson, requireApiKey, type ApiContext } from "@/lib/security/api-auth";
import { buildDeadlineIcs, deadlinesForCompanies } from "@/lib/security/deadline-feed";
import { getOrgPolicy } from "@/lib/security/org-policy";
import { consumeRateLimit } from "@/lib/security/throttle";
import { findActiveToken } from "@/lib/security/tokens";

export const dynamic = "force-dynamic";

/**
 * Public REST API, v1 (read-only). One route file keeps the Worker bundle small.
 *   GET /api/v1/companies                       companies:read
 *   GET /api/v1/companies/{slug}                companies:read
 *   GET /api/v1/companies/{slug}/cap-table      captable:read
 *   GET /api/v1/companies/{slug}/ledger         captable:read
 *   GET /api/v1/deadlines[?include=filed]       compliance:read
 *   GET /api/v1/calendar/{token}.ics            personal calendar feed (the token is the credential)
 *   GET /api/v1/openapi.json                    OpenAPI 3.1 description of this API (public)
 * Auth: `Authorization: Bearer stk_live_…` (organisation API key, limited to what its maker may see).
 */
export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path ?? [];
  try {
    const [a, b, c, ...rest] = path;
    if (rest.length > 0) return apiError(404, "Unknown endpoint.", "not_found");
    if (a === "calendar" && b && !c) return calendarFeed(b);
    if (a === "companies" && !b) return companies(req);
    if (a === "companies" && b && !c) return company(req, b);
    if (a === "companies" && b && c === "cap-table") return capTableRoute(req, b);
    if (a === "companies" && b && c === "ledger") return ledger(req, b);
    if (a === "deadlines" && !b) return deadlinesRoute(req);
    if (a === "openapi.json" && !b) return openApiResponse(req);
    return apiError(404, "Unknown endpoint. See the API section in Settings > Security.", "not_found");
  } catch (err) {
    return serverError(err, `API ${path.join("/")}`);
  }
}

/** A key opens the companies its maker may open today. */
const mayOpen = (ctx: ApiContext, startupId: string) => !ctx.allowedStartupIds || ctx.allowedStartupIds.has(startupId);

async function keyCompany(ctx: ApiContext, slug: string) {
  const s = await findCompany(ctx.firmId, slug);
  return s && mayOpen(ctx, s.id) ? s : null;
}

async function companies(req: Request) {
  const g = await requireApiKey(req, "companies:read");
  if (!g.ok) return g.response;
  return apiJson({ data: (await listCompanies(g.ctx.firmId)).filter((s) => mayOpen(g.ctx, s.id)).map(companyView) });
}

async function company(req: Request, slug: string) {
  const g = await requireApiKey(req, "companies:read");
  if (!g.ok) return g.response;
  const s = await keyCompany(g.ctx, slug);
  if (!s) return apiError(404, "Company not found.", "not_found");
  return apiJson({ data: companyView(s) });
}

/** Current holdings, one row per instrument. Private notes are left out. */
async function capTableRoute(req: Request, slug: string) {
  const g = await requireApiKey(req, "captable:read");
  if (!g.ok) return g.response;
  const s = await keyCompany(g.ctx, slug);
  if (!s) return apiError(404, "Company not found.", "not_found");
  return apiJson(await capTable(s));
}

/** The securities ledger (allotments, transfers, grants), oldest first. */
async function ledger(req: Request, slug: string) {
  const g = await requireApiKey(req, "captable:read");
  if (!g.ok) return g.response;
  const s = await keyCompany(g.ctx, slug);
  if (!s) return apiError(404, "Company not found.", "not_found");
  return apiJson(await shareLedger(s));
}

async function deadlinesRoute(req: Request) {
  const g = await requireApiKey(req, "compliance:read");
  if (!g.ok) return g.response;
  const includeFiled = new URL(req.url).searchParams.get("include") === "filed";
  const open = await listOpsCompanyIdsForUser({ memberships: await getUserMemberships(g.ctx.userId), userId: g.ctx.userId }, "compliance:read");
  const companyIds = [...open].filter(([, firmId]) => firmId === g.ctx.firmId).map(([id]) => id);
  return apiJson({ data: await deadlines(g.ctx.firmId, { includeFiled, companyIds }) });
}

const feedNotFound = () => new NextResponse("Not found", { status: 404, headers: { "cache-control": "no-store" } });

/**
 * A personal calendar feed for Google, Outlook and Apple Calendar. Calendar apps can't sign in, so the long
 * random token in the link is the credential; access is re-checked on every fetch. Organisations with an IP
 * allowlist, or that require two-step verification the user hasn't turned on, are left out, since calendar
 * servers fetch from their own networks.
 */
async function calendarFeed(raw: string) {
  try {
    const feed = await findActiveToken("cal", raw.replace(/\.ics$/, ""));
    if (!feed) return feedNotFound();
    if (!(await consumeRateLimit(`calfeed:${feed.id}`, 120, 60 * 60_000)).allowed) return new NextResponse("Too many requests", { status: 429 });
    const db = await getDb();
    const [user] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, feed.userId)).limit(1);
    if (!user || user.deletedAt) return feedNotFound();
    const ids = await listOpsCompanyIdsForUser({ memberships: await getUserMemberships(user.id), userId: user.id }, "compliance:read");
    const allowed: string[] = [];
    for (const [companyId, firmId] of ids) {
      const p = await getOrgPolicy(firmId);
      if (p.ipAllowlist.length > 0 || (p.requireMfa && !user.mfaEnabled)) continue;
      allowed.push(companyId);
    }
    const ics = buildDeadlineIcs(await deadlinesForCompanies(allowed), {
      name: "Stakethread deadlines",
      appUrl: (process.env.APP_BASE_URL || "https://stakethread.mldynamic.com").replace(/\/$/, ""),
    });
    return new NextResponse(ics, {
      headers: {
        "content-type": "text/calendar; charset=utf-8",
        "content-disposition": 'inline; filename="stakethread-deadlines.ics"',
        "cache-control": "private, max-age=900",
        "x-robots-tag": "noindex",
      },
    });
  } catch {
    return new NextResponse("Calendar unavailable", { status: 503 });
  }
}
