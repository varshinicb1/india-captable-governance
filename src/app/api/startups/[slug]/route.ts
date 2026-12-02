import { NextResponse } from "next/server";
import {
  getDocuments,
  getDrafts,
  getInstruments,
  getLedgerData,
  getLinks,
  getStartupBySlug,
  linkState,
  toDomain,
} from "@/lib/queries";
import { buildCapTable } from "@/lib/domain/captable";
import { activeProvider } from "@/lib/ai";
import { getCompanyFilings } from "@/lib/filings/queue";

export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const startup = await getStartupBySlug(slug);
    if (!startup) return NextResponse.json({ error: "Startup not found" }, { status: 404 });

    const ledger = await getLedgerData(startup);
    const filings = await getCompanyFilings(startup);
    const [instrumentRows, draftRows, documentRows, linkRows] = await Promise.all([
      getInstruments(startup.id),
      getDrafts(startup.id),
      getDocuments(startup.id),
      getLinks(startup.id),
    ]);

    const capTable = buildCapTable(instrumentRows.map(toDomain));
    const now = new Date();

    return NextResponse.json({
      startup,
      instruments: instrumentRows,
      capTable,
      drafts: draftRows,
      documents: documentRows,
      shareLinks: linkRows.map((l) => ({ ...l, state: linkState(l, now) })),
      aiProvider: activeProvider(),
      events: ledger.events,
      stakeholders: ledger.stakeholders,
      filings: filings.packs,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load startup workspace" },
      { status: 500 },
    );
  }
}
