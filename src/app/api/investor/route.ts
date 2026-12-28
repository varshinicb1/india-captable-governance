import { NextResponse } from "next/server";
import { serverError } from "@/lib/access/http";
import { claimAutomaticAccess, listInvestorLinks, loadInvestorCompany } from "@/lib/investor/access";
import { noStore, openInvestorLinks, requireInvestorSession } from "@/lib/investor/guard";

export const dynamic = "force-dynamic";

/** The signed-in investor's portfolio: every company they hold in, with their own holdings and what each company shared. */
export async function GET(req: Request) {
  try {
    const g = await requireInvestorSession(req);
    if (!g.ok) return g.response;
    await claimAutomaticAccess(g.ctx.user);
    const { links, block } = await openInvestorLinks(req, g.ctx.user, await listInvestorLinks(g.ctx.user.id));
    if (block) return block;
    const companies = await Promise.all(
      links.map(async (l) => {
        const v = await loadInvestorCompany(l, g.ctx.user.id, { updates: 1 });
        return {
          slug: v.startup.slug,
          name: v.startup.name,
          holder: v.holder,
          categories: v.access.categories,
          capTable: v.access.capTable.state,
          totals: v.holdings?.equity.totals ?? null,
          certificates: v.certificates.length,
          files: v.files.length,
          latestUpdate: v.updates[0] ? { title: v.updates[0].title, createdAt: v.updates[0].createdAt } : null,
        };
      }),
    );
    return NextResponse.json({ companies }, { headers: noStore });
  } catch (err) {
    return serverError(err, "Investor portfolio");
  }
}
