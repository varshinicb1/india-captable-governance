import type { Metadata } from "next";
import { headers } from "next/headers";
import { viewCapTableByLink } from "@/lib/investor/access";
import { SharedCapTableView } from "@/components/investor/shared-cap-table";
import { Card } from "@/components/ui/primitives";
import { OrbitNote } from "@/components/brand/OrbitMascot";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Cap table", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** A company's cap table shared by link (names and holdings only). Every visit is logged for the company. */
export default async function SharedCapTablePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = await viewCapTableByLink(token, await headers());
  if (!r.ok) {
    return (
      <div className="page max-w-2xl">
        <Card className="p-6">
          <OrbitNote pose="think" title="This link isn't active">
            It may have expired or been switched off. Ask the company for a new one.
          </OrbitNote>
        </Card>
      </div>
    );
  }
  return (
    <div className="page space-y-6">
      <header className="space-y-2 max-w-2xl">
        <h1 className="page-title text-fg">{r.startup.name}: cap table</h1>
        <p className="text-[15px] text-fg-secondary">
          Shared with {r.link.label}. Names and holdings on a fully diluted basis, as of today. The company sees when this link is opened, and
          it stops working on {new Date(r.link.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}.
        </p>
      </header>
      <Card className="p-5 sm:p-6">
        <SharedCapTableView table={r.table} />
      </Card>
    </div>
  );
}
