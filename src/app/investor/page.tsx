import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { openPageInvestorLinks, requirePageSession } from "@/lib/access/server";
import { claimAutomaticAccess, listInvestorLinks, loadInvestorCompany, type InvestorCompanyView } from "@/lib/investor/access";
import { CATEGORY_LABELS } from "@/lib/investor/categories";
import { Card } from "@/components/ui/primitives";
import { OrbitNote } from "@/components/brand/OrbitMascot";
import { fmtInrCompact, fmtNum } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Your investments",
  description: "Every company you hold shares or debentures in, with your certificates, their documents and updates.",
};

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/**
 * Investor home: one list of every company the signed-in person holds in (shareholders and debenture holders).
 * Built only from their own investor memberships, so no other company can appear here.
 */
export default async function InvestorHomePage() {
  const ctx = await requirePageSession("/investor");
  await claimAutomaticAccess(ctx.user);
  const links = await openPageInvestorLinks(ctx.user, await listInvestorLinks(ctx.user.id));
  // A company or firm account with no holdings anywhere has no investor view: send it to its own workspace.
  // (Happens when the last person signed out here and the next one signs in with ?next=/investor.)
  if (links.length === 0 && ctx.user.role !== "investor" && ctx.memberships.orgs.length > 0) redirect("/dashboard");
  const companies: InvestorCompanyView[] = await Promise.all(links.map((l) => loadInvestorCompany(l, ctx.user.id, { updates: 1 })));

  const totals = companies.reduce(
    (a, c) => {
      const t = c.holdings?.equity.totals;
      return t ? { invested: a.invested + t.investedInr, worth: a.worth + t.sharesValueInr + t.vestedGainInr } : a;
    },
    { invested: 0, worth: 0 },
  );

  return (
    <div className="page space-y-8">
      <header className="space-y-2 max-w-2xl">
        <h1 className="page-title text-fg">Your investments</h1>
        <p className="text-[15px] text-fg-secondary">
          Every company you hold shares or debentures in. Open one for your share certificates, its cap table, the reports it shares and its
          updates.
        </p>
      </header>

      {companies.length === 0 ? (
        <Card className="p-6">
          <OrbitNote pose="think" title="No companies linked to you yet">
            Ask the company to add your email to its cap table, or to invite you as an investor. It shows up here as soon as they do. Use{" "}
            {ctx.user.email} when they ask.
          </OrbitNote>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            <Stat label="Companies" value={String(companies.length)} />
            <Stat label="Invested" value={fmtInrCompact(totals.invested)} />
            <Stat
              label="Worth on latest valuations"
              value={fmtInrCompact(totals.worth)}
              note={totals.invested > 0 ? `${(totals.worth / totals.invested).toFixed(2)}× what you put in` : undefined}
            />
          </div>

          <Card className="p-0 overflow-hidden">
            <ul className="divide-y divide-line">
              {companies.map((c) => {
                const t = c.holdings?.equity.totals;
                return (
                  <li key={c.startup.slug}>
                    <Link
                      href={`/investor/${c.startup.slug}`}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition hover:bg-surface-subtle sm:px-6"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-[16px] font-medium text-fg">{c.startup.name}</p>
                        <p className="text-[13px] text-fg-muted">
                          {c.access.categories.length > 0 ? c.access.categories.map((k) => CATEGORY_LABELS[k].replace(/s$/, "")).join(", ") : "Not linked to a holding yet"}
                          {c.updates[0] ? ` · Latest update ${fmtDate(c.updates[0].createdAt)}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-4">
                        {t && t.sharesHeld > 0 && (
                          <div className="text-right">
                            <p className="font-num text-[15px] font-medium text-fg">{fmtNum(t.sharesHeld)} shares</p>
                            <p className="font-num text-[13px] text-fg-muted">{t.fdPct.toFixed(2)}% fully diluted</p>
                          </div>
                        )}
                        <ArrowRight className="h-4 w-4 text-fg-muted" aria-hidden />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
          <p className="text-[13px] text-fg-muted max-w-3xl">
            Values use each company&apos;s latest valuation report or round price on a fully diluted basis. They are estimates, before liquidation
            preferences and tax.
          </p>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card className="p-4 sm:p-5 min-w-0">
      <p className="text-[13px] text-fg-muted">{label}</p>
      <p className="mt-1 text-3xl font-semibold text-fg font-num truncate">{value}</p>
      {note && <p className="mt-1 text-xs text-fg-muted">{note}</p>}
    </Card>
  );
}
