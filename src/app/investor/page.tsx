import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, FileText, Megaphone } from "lucide-react";
import { requirePageSession } from "@/lib/access/server";
import { getStartupAccess } from "@/lib/access/accounts";
import { getDocuments } from "@/lib/queries";
import { loadHolderView, type PortalCompanyView } from "@/lib/portal/store";
import { listUpdates, type InvestorUpdate } from "@/lib/portal/updates";
import { Badge, Card } from "@/components/ui/primitives";
import { OrbitNote } from "@/components/brand/OrbitMascot";
import { fmtInrCompact, fmtNum } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Investor portal — Stakethread",
  description: "Your holdings, documents and founder updates across every company you have invested in.",
};

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

interface CompanyCard {
  slug: string;
  name: string;
  view: PortalCompanyView | null;
  updates: InvestorUpdate[];
  documents: { id: string; name: string; category: string }[];
}

/**
 * Investor portal: every company where the signed-in person is an investor (or a linked holder who may read
 * the cap table). Holdings come only from their own linked holder name.
 */
export default async function InvestorPortalPage() {
  const ctx = await requirePageSession("/investor");
  const memberships = ctx.memberships.companies.filter((c) => c.role === "investor" || c.holderName?.trim());
  const cards: CompanyCard[] = [];
  for (const m of memberships) {
    const access = await getStartupAccess(ctx.user.id, { startupId: m.startupId });
    if (!access) continue;
    const canSeeCompany = access.permissions.has("captable:read");
    if (!canSeeCompany && m.role !== "investor") continue; // employees use My equity
    const [view, updates, docs] = await Promise.all([
      loadHolderView({ startup: access.startup, holderName: access.holderName, companyRole: access.companyRole }),
      canSeeCompany ? listUpdates(access.startup.id, 6) : Promise.resolve([]),
      access.permissions.has("documents:read") ? getDocuments(access.startup.id) : Promise.resolve([]),
    ]);
    cards.push({
      slug: access.startup.slug,
      name: access.startup.name,
      view,
      updates,
      documents: docs.slice(0, 6).map((d) => ({ id: d.id, name: d.name, category: d.category })),
    });
  }

  const invested = cards.reduce((a, c) => a + (c.view?.equity.totals.investedInr ?? 0), 0);
  const value = cards.reduce((a, c) => a + (c.view ? c.view.equity.totals.sharesValueInr + c.view.equity.totals.vestedGainInr : 0), 0);

  return (
    <div className="page space-y-8">
      <header className="space-y-2 max-w-2xl">
        <p className="eyebrow">Investor portal</p>
        <h1 className="page-title text-fg">Your portfolio</h1>
        <p className="text-[15px] text-fg-secondary">
          What you hold in each company, what it is worth on the latest valuation, the documents shared with you and the founders&apos; updates.
        </p>
      </header>

      {cards.length === 0 ? (
        <Card className="p-6">
          <OrbitNote pose="think" title="No investments are linked to your account yet">
            When a company invites you as an investor and links you to your name on its cap table, your holdings, documents and their
            updates show up here.
          </OrbitNote>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            <Stat label="Companies" value={String(cards.length)} />
            <Stat label="Invested" value={fmtInrCompact(invested)} />
            <Stat label="Worth on latest valuations" value={fmtInrCompact(value)} note={invested > 0 ? `${(value / invested).toFixed(2)}× what you put in` : undefined} />
          </div>

          {cards.map((c) => (
            <Card key={c.slug} className="p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="section-title text-fg">{c.name}</h2>
                  {c.view && (
                    <p className="text-[13px] text-fg-muted">
                      {c.view.startup.stage} · {c.view.startup.city}
                    </p>
                  )}
                </div>
                <Link href={`/startups/${c.slug}`} className="btn btn-secondary btn-sm">
                  Cap table <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {c.view && (c.view.equity.shares.length > 0 || c.view.equity.grants.length > 0) ? (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <Fact label="Shares (as converted)">{fmtNum(c.view.equity.totals.sharesHeld)}</Fact>
                  <Fact label="Ownership, fully diluted">{c.view.equity.totals.fdPct.toFixed(2)}%</Fact>
                  <Fact label="Invested">{fmtInrCompact(c.view.equity.totals.investedInr)}</Fact>
                  <Fact label="Worth today">{fmtInrCompact(c.view.equity.totals.sharesValueInr + c.view.equity.totals.vestedGainInr)}</Fact>
                  {c.view.equity.shares
                    .filter((s) => s.pendingConversion)
                    .map((s) => (
                      <p key={s.id} className="col-span-2 lg:col-span-4 text-[13px] text-fg-secondary">
                        {s.series}: {fmtInrCompact(s.investedInr)} converts to shares in the next priced round.
                      </p>
                    ))}
                </div>
              ) : (
                <p className="text-[13px] text-fg-muted">Your holdings aren&apos;t linked yet. Ask the company to link your invite to your name on the cap table.</p>
              )}

              <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
                <section className="space-y-3 min-w-0">
                  <h3 className="flex items-center gap-2 text-[14px] font-medium text-fg">
                    <Megaphone className="h-4 w-4 text-fg-muted" /> Founder updates
                  </h3>
                  {c.updates.length === 0 ? (
                    <p className="text-[13px] text-fg-muted">No updates yet.</p>
                  ) : (
                    c.updates.map((u, i) => <UpdateView key={u.id} u={u} open={i === 0} />)
                  )}
                </section>
                <section className="space-y-3 min-w-0">
                  <h3 className="flex items-center gap-2 text-[14px] font-medium text-fg">
                    <FileText className="h-4 w-4 text-fg-muted" /> Documents shared with you
                  </h3>
                  {c.documents.length === 0 ? (
                    <p className="text-[13px] text-fg-muted">None yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {c.documents.map((d) => (
                        <li key={d.id} className="flex items-center justify-between gap-2 text-[13px]">
                          <span className="truncate text-fg-secondary">{d.name}</span>
                          <Badge>{d.category}</Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </Card>
          ))}
        </>
      )}
      <p className="text-[13px] text-fg-muted max-w-3xl">
        Values use each company&apos;s latest valuation report or round price on a fully diluted basis. They are estimates, before
        liquidation preferences and tax.
      </p>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card className="p-4 sm:p-5 min-w-0">
      <p className="text-[13px] text-fg-muted">{label}</p>
      <p className="mt-1 text-3xl font-semibold text-fg tabular-nums truncate">{value}</p>
      {note && <p className="mt-1 text-xs text-fg-muted">{note}</p>}
    </Card>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-surface-subtle px-3 py-2.5 min-w-0">
      <p className="text-xs text-fg-muted">{label}</p>
      <p className="mt-0.5 text-[15px] font-medium text-fg tabular-nums">{children}</p>
    </div>
  );
}

function UpdateView({ u, open }: { u: InvestorUpdate; open: boolean }) {
  return (
    <details open={open} className="group rounded-xl border border-line px-4 py-3">
      <summary className="flex cursor-pointer list-none items-baseline justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 truncate text-[14px] font-medium text-fg">{u.title}</span>
        <span className="shrink-0 text-xs text-fg-muted">
          {u.period} · {fmtDate(u.createdAt)}
        </span>
      </summary>
      <div className="mt-3 space-y-3 text-[13px] text-fg-secondary">
        {u.metrics.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {u.metrics.map((m, i) => (
              <span key={i} className="rounded-lg bg-surface-subtle px-2.5 py-1.5">
                <span className="text-fg-muted">{m.label}</span> <span className="font-medium text-fg">{m.value}</span>
              </span>
            ))}
          </div>
        )}
        {u.highlights && <p className="whitespace-pre-line">{u.highlights}</p>}
        {u.asks && (
          <p className="whitespace-pre-line">
            <span className="font-medium text-fg">Asks: </span>
            {u.asks}
          </p>
        )}
        <p className="text-xs text-fg-muted">From {u.author}</p>
      </div>
    </details>
  );
}
