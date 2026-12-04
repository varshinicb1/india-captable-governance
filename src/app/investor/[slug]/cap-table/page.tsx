import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { viewCapTableAsInvestor } from "@/lib/investor/access";
import { requirePageInvestor } from "@/lib/investor/page";
import { SharedCapTableView } from "@/components/investor/shared-cap-table";
import { Card } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Cap table", robots: { index: false } };

/** The cap table for an investor the company has opened it to. Each view is in the company's audit trail. */
export default async function InvestorCapTablePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { ctx, link } = await requirePageInvestor(slug, `/investor/${slug}/cap-table`);
  const r = await viewCapTableAsInvestor(link, ctx.user, await headers());
  if (!r.ok) redirect(`/investor/${slug}`);
  return (
    <div className="page space-y-6">
      <header className="space-y-2 max-w-2xl">
        <Link href={`/investor/${slug}`} className="text-[13px] text-fg-muted hover:text-fg hover:underline">
          {link.startup.name}
        </Link>
        <h1 className="page-title text-fg">Cap table</h1>
        <p className="text-[15px] text-fg-secondary">
          Names and holdings on a fully diluted basis, as of today. Contact details, PAN and prices paid stay with the company. The company sees
          that you opened this page.
        </p>
      </header>
      <Card className="p-5 sm:p-6">
        <SharedCapTableView table={r.table} />
      </Card>
    </div>
  );
}
