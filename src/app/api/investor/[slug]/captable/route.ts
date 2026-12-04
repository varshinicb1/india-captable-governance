import { NextResponse } from "next/server";
import { serverError } from "@/lib/access/http";
import { viewCapTableAsInvestor } from "@/lib/investor/access";
import { noStore, requireInvestor } from "@/lib/investor/guard";

export const dynamic = "force-dynamic";

/**
 * The cap table as an investor sees it: names and holdings only. Every view is written to the audit trail and the
 * company is told. 403 when the company hasn't opened it to this investor yet.
 */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requireInvestor(req, slug);
    if (!g.ok) return g.response;
    const r = await viewCapTableAsInvestor(g.ctx.link, g.ctx.user, req);
    if (!r.ok) return NextResponse.json({ error: "The company hasn't opened its cap table to you.", access: r.access }, { status: 403, headers: noStore });
    return NextResponse.json({ capTable: r.table, via: r.via }, { headers: noStore });
  } catch (err) {
    return serverError(err, "Investor cap table");
  }
}
