import type { Metadata } from "next";
import Link from "next/link";
import { requirePageStartupAccess } from "@/lib/access/server";
import { loadAdminState } from "@/lib/investor/admin";
import { InvestorAccessAdmin } from "@/components/investor/investor-access-lazy";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Investor access",
  description: "Choose which shareholders and debenture holders see the cap table, share it by link, and see who looked.",
};

/** Company side of the investor view: cap table access per group of holders, requests, links, shared files, views. */
export default async function InvestorAccessPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requirePageStartupAccess(slug, "captable:write", `/portal/${slug}/investors`);
  const startup = ctx.startup!;
  const state = await loadAdminState(startup);
  return (
    <div className="page space-y-6">
      <header className="space-y-2 max-w-2xl">
        <Link href={`/portal/${slug}`} className="text-[13px] text-fg-muted hover:text-fg hover:underline">
          {startup.name}
        </Link>
        <h1 className="page-title text-fg">Investor access</h1>
        <p className="text-[15px] text-fg-secondary">
          Your shareholders and debenture holders get a free investor login with their holding, their own share certificates, your updates and
          the reports you share. You decide who also sees the cap table, and you are told every time someone opens it.
        </p>
      </header>
      <InvestorAccessAdmin slug={slug} initial={state} />
    </div>
  );
}
