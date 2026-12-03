import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { getDocuments, getDrafts, getInstruments, getLedgerData, getLinks, linkState, toDomain } from "@/lib/queries";
import { buildCapTable } from "@/lib/domain/captable";
import { activeProvider } from "@/lib/ai";
import { getCompanyFilings } from "@/lib/filings/queue";

/**
 * Company workspace payload, trimmed to what the caller's role allows:
 * ESOP holders see only their own instruments, share-link tokens only go to people who manage links, etc.
 */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "company:read", { startupSlug: slug });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;
    const can = (p: Parameters<typeof g.ctx.permissions.has>[0]) => g.ctx.permissions.has(p);

    const fullCapTable = can("captable:read");
    const ownOnly = !fullCapTable && can("holdings:read_own");
    const [instrumentRows, draftRows, documentRows, linkRows] = await Promise.all([
      fullCapTable || ownOnly ? getInstruments(startup.id) : Promise.resolve([]),
      can("drafts:read") ? getDrafts(startup.id) : Promise.resolve([]),
      can("documents:read") ? getDocuments(startup.id) : Promise.resolve([]),
      can("links:manage") ? getLinks(startup.id) : Promise.resolve([]),
    ]);
    const holder = g.ctx.holderName?.trim().toLowerCase();
    const visibleInstruments = fullCapTable
      ? instrumentRows
      : holder
        ? instrumentRows.filter((i) => i.holder.trim().toLowerCase() === holder)
        : [];
    const ledger = fullCapTable ? await getLedgerData(startup) : { events: [], stakeholders: [] };
    const filings = can("filings:read") ? (await getCompanyFilings(startup)).packs : [];
    const now = new Date();

    return NextResponse.json({
      startup,
      access: {
        orgRole: g.ctx.orgRole,
        companyRole: g.ctx.companyRole,
        permissions: [...g.ctx.permissions],
      },
      instruments: visibleInstruments,
      capTable: buildCapTable(visibleInstruments.map(toDomain)),
      drafts: draftRows,
      documents: documentRows,
      shareLinks: linkRows.map((l) => ({ ...l, state: linkState(l, now) })),
      aiProvider: activeProvider(),
      events: ledger.events,
      stakeholders: ledger.stakeholders,
      filings,
    });
  } catch (err) {
    return serverError(err, "Load company workspace");
  }
}
