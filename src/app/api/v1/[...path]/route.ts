import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getUserMemberships } from "@/lib/access/accounts";
import { serverError } from "@/lib/access/http";
import { listOpsCompanyIdsForUser } from "@/lib/access/ops-guard";
import { apiError, apiJson, apiStartup, requireApiKey } from "@/lib/security/api-auth";
import { buildDeadlineIcs, deadlinesForCompanies, opsCompanyIdsForFirm } from "@/lib/security/deadline-feed";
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
 * Auth: `Authorization: Bearer stk_live_…` (organisation API key).
 */
export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path ?? [];
  try {
    const [a, b, c, ...rest] = path;
    if (rest.length > 0) return apiError(404, "Unknown endpoint.", "not_found");
    if (a === "calendar" && b && !c) return calendarFeed(b);
    if (a === "companies" && !b) return companies(req);
    if (a === "companies" && b && !c) return company(req, b);
    if (a === "companies" && b && c === "cap-table") return capTable(req, b);
    if (a === "companies" && b && c === "ledger") return ledger(req, b);
    if (a === "deadlines" && !b) return deadlines(req);
    return apiError(404, "Unknown endpoint. See the API section in Settings > Security.", "not_found");
  } catch (err) {
    return serverError(err, `API ${path.join("/")}`);
  }
}

function companyView(s: typeof schema.startups.$inferSelect) {
  return {
    slug: s.slug,
    name: s.name,
    cin: s.cin,
    sector: s.sector,
    city: s.city,
    state: s.state,
    stage: s.stage,
    incorporationYear: s.incorporationYear,
    faceValueInr: s.faceValueInr,
    authorisedShares: s.authorisedShares,
    latestValuationInr: s.latestValuationInr,
  };
}

async function companies(req: Request) {
  const g = await requireApiKey(req, "companies:read");
  if (!g.ok) return g.response;
  const db = await getDb();
  const rows = await db.select().from(schema.startups).where(eq(schema.startups.firmId, g.ctx.firmId)).orderBy(asc(schema.startups.name));
  return apiJson({ data: rows.map(companyView) });
}

async function company(req: Request, slug: string) {
  const g = await requireApiKey(req, "companies:read");
  if (!g.ok) return g.response;
  const s = await apiStartup(g.ctx, slug);
  if (!s) return apiError(404, "Company not found.", "not_found");
  return apiJson({ data: companyView(s) });
}

/** Current holdings, one row per instrument. Private notes are left out. */
async function capTable(req: Request, slug: string) {
  const g = await requireApiKey(req, "captable:read");
  if (!g.ok) return g.response;
  const s = await apiStartup(g.ctx, slug);
  if (!s) return apiError(404, "Company not found.", "not_found");
  const db = await getDb();
  const rows = await db.select().from(schema.instruments).where(eq(schema.instruments.startupId, s.id)).orderBy(asc(schema.instruments.holder));
  const data = rows.map((r) => ({
    id: r.id,
    holder: r.holder,
    holderType: r.holderType,
    kind: r.kind,
    series: r.series,
    shares: r.shares,
    vestedShares: r.vestedShares,
    investedInr: r.investedInr,
    conversionRatio: r.conversionRatio,
    liquidationMultiple: r.liqMultiple,
    participating: r.participating,
    seniority: r.seniority,
    strikeInr: r.strikeInr,
    capInr: r.capInr,
    discountPct: r.discountPct,
    interestPct: r.interestPct,
    issueDate: r.issueDate,
  }));
  const sharesIssued = rows.filter((r) => r.kind === "equity" || r.kind === "ccps").reduce((n, r) => n + r.shares, 0);
  return apiJson({ company: s.slug, asOf: new Date().toISOString(), totals: { instruments: rows.length, sharesIssued }, data });
}

/** The securities ledger (allotments, transfers, grants), oldest first. */
async function ledger(req: Request, slug: string) {
  const g = await requireApiKey(req, "captable:read");
  if (!g.ok) return g.response;
  const s = await apiStartup(g.ctx, slug);
  if (!s) return apiError(404, "Company not found.", "not_found");
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.securitiesEvents)
    .where(eq(schema.securitiesEvents.startupId, s.id))
    .orderBy(asc(schema.securitiesEvents.eventDate))
    .limit(5000);
  return apiJson({
    company: s.slug,
    data: rows.map((r) => ({
      id: r.id,
      eventType: r.eventType,
      eventDate: r.eventDate,
      kind: r.kind,
      series: r.series,
      holder: r.holder,
      counterparty: r.counterparty,
      quantity: r.quantity,
      pricePerUnit: r.pricePerUnit,
      amountInr: r.amountInr,
    })),
  });
}

async function deadlines(req: Request) {
  const g = await requireApiKey(req, "compliance:read");
  if (!g.ok) return g.response;
  const includeDone = new URL(req.url).searchParams.get("include") === "filed";
  const data = await deadlinesForCompanies(await opsCompanyIdsForFirm(g.ctx.firmId), { includeDone });
  return apiJson({ data: data.map(({ companyId: _c, ...d }) => d) });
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
    const ids = await listOpsCompanyIdsForUser({ memberships: await getUserMemberships(user.id) });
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
