"use client";

import { useMemo, useState } from "react";
import { EmptyState } from "@/components/brand/RiveAsset";
import Link from "next/link";
import { motion } from "motion/react";
import { toast } from "sonner";
import { ArrowUpRight, Ban, Calculator, ExternalLink, FileText, FolderLock, Layers, PieChart } from "lucide-react";
import { buildCapTable } from "@/lib/domain/captable";
import { modelRound, type PoolTiming } from "@/lib/domain/round";
import type { Instrument, InstrumentKind } from "@/lib/domain/types";
import { DRAFT_STATUS_META, type DraftStatus } from "@/lib/drafts";
import { ROLE_META, type DataRoomRole, type LinkState } from "@/lib/dataroom";
import type { DraftRow, InstrumentRow, ShareLinkRow, StartupRow } from "@/lib/queries";
import { fmtInrCompact, fmtNum, fmtPct } from "@/lib/format";
import { Badge, Button, Card, NoticeBanner } from "@/components/ui/primitives";
import { EquityDonutChart, OwnershipSvgBar } from "@/components/ui/equity-charts-lazy";
import { KineticInrCompact, KineticInt, KineticPct, KineticPrice } from "@/components/ui/kinetic-number";
import { useMoney } from "@/jurisdictions/react";

interface Props {
  startup: StartupRow;
  instruments: InstrumentRow[];
  drafts: DraftRow[];
  shareLinks: (ShareLinkRow & { state: LinkState })[];
  /** False for people the company workspace sends straight back here, so no button leads to it. */
  canOpenWorkspace: boolean;
}

export function FounderDashboard({ startup, instruments, drafts, shareLinks: initialLinks, canOpenWorkspace }: Props) {
  const { compact: fmtInrCompact, number: fmtNum, unit: U } = useMoney();
  const [links, setLinks] = useState(initialLinks);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [quickRaiseCr, setQuickRaiseCr] = useState(Math.max(5, Math.round((startup.latestValuationInr || 300_000_000) / (4 * U.factor))));
  const [quickPreCr, setQuickPreCr] = useState(Math.max(15, Math.round((startup.latestValuationInr || 300_000_000) / U.factor)));
  const [poolTiming, setPoolTiming] = useState<PoolTiming>("pre_money");

  const domainInstruments: Instrument[] = useMemo(
    () =>
      instruments.map((r) => ({
        id: r.id,
        holder: r.holder,
        holderType: r.holderType as Instrument["holderType"],
        kind: r.kind as InstrumentKind,
        series: r.series,
        shares: r.shares,
        vestedShares: r.vestedShares,
        investedInr: r.investedInr,
        conversionRatio: r.conversionRatio,
        liqMultiple: r.liqMultiple,
        participating: r.participating,
        participationCapMultiple: r.participationCapMultiple,
        seniority: r.seniority,
        strikeInr: r.strikeInr,
        interestPct: r.interestPct,
        discountPct: r.discountPct,
        capInr: r.capInr,
        paidToDateInr: r.paidToDateInr,
        accruedYears: r.accruedYears,
      })),
    [instruments],
  );

  const cap = useMemo(() => buildCapTable(domainInstruments), [domainInstruments]);

  const founderHoldings = cap.holdings.filter((h) => h.holderType === "founder");
  const founderTotalPct = founderHoldings.reduce((a, h) => a + h.fdPct, 0);
  const founderTotalShares = founderHoldings.reduce((a, h) => a + h.fdShares, 0);
  const investorTotalPct = cap.holdings.filter((h) => h.holderType === "investor").reduce((a, h) => a + h.fdPct, 0);
  const investorTotalShares = cap.holdings.filter((h) => h.holderType === "investor").reduce((a, h) => a + h.fdShares, 0);
  const esopGrantedPct = cap.holdings.filter((h) => h.holderType === "employee").reduce((a, h) => a + h.fdPct, 0);
  const esopGrantedShares = cap.holdings.filter((h) => h.holderType === "employee").reduce((a, h) => a + h.fdShares, 0);
  const esopPoolPct = cap.holdings.filter((h) => h.holderType === "pool").reduce((a, h) => a + h.fdPct, 0);
  const esopPoolShares = cap.holdings.filter((h) => h.holderType === "pool").reduce((a, h) => a + h.fdShares, 0);

  const quickModel = useMemo(() => {
    try {
      return modelRound(domainInstruments, {
        preMoneyInr: Math.max(1, quickPreCr) * U.factor,
        investmentInr: Math.max(0, quickRaiseCr) * U.factor,
        targetPoolPct: 10,
        poolTiming,
        investorName: "Next round lead",
        seriesLabel: "Next Round",
        convertNotes: true,
      });
    } catch {
      return null;
    }
  }, [domainInstruments, quickPreCr, quickRaiseCr, poolTiming, U.factor]);

  const founderPostPct = quickModel
    ? quickModel.holdings.filter((h) => h.holderType === "founder").reduce((a, h) => a + h.afterPct, 0)
    : founderTotalPct;

  const activeLinks = links.filter((l) => l.state === "active");

  const revokeLink = async (id: string, label: string) => {
    setRevokingId(id);
    try {
      const res = await fetch(`/api/links/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "revoke" }),
      });
      if (!res.ok) throw new Error("Failed to revoke data-room link");
      setLinks((prev) => prev.map((l) => (l.id === id ? { ...l, state: "revoked", revokedAt: new Date() } : l)));
      toast.success(`Revoked data-room link for ${label}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not revoke link");
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="page space-y-10">
      {/* Editorial Founder Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="text-xs font-medium text-fg-muted">
            Founder view · {startup.founderName}
          </p>
          <h1 className="page-title text-fg">
            {startup.name}
          </h1>
          <p className="text-xs text-fg-muted">
            <span className="font-num">{startup.cin}</span> · {startup.stage} · {startup.city}, {startup.state}
          </p>
        </div>

        {canOpenWorkspace && (
          <Link
            href={`/startups/${startup.slug}`}
            className="btn btn-primary shrink-0"
          >
            Open company workspace
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      {/* Executive Kinetic Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 lg:gap-6 [&>*]:min-w-0">
        <Card className="p-6">
          <p className="text-xs font-medium text-fg-muted">Founders (fully diluted)</p>
          <div className="mt-2 font-num text-2xl sm:text-3xl font-semibold text-accent">
            <KineticPct value={founderTotalPct} />
          </div>
          <p className="mt-1.5 text-xs text-fg-muted">{founderHoldings.length} founding holders</p>
        </Card>
        <Card className="p-6">
          <p className="text-xs font-medium text-fg-muted">Investors (fully diluted)</p>
          <div className="mt-2 font-num text-2xl sm:text-3xl font-semibold text-fg">
            <KineticPct value={investorTotalPct} />
          </div>
          <p className="mt-1.5 text-xs text-fg-muted font-num">
            {cap.unconvertedNotes.length > 0 ? `+ ${fmtInrCompact(cap.unconvertedNotesInr)} open notes` : "No unconverted notes"}
          </p>
        </Card>
        <Card className="p-6">
          <p className="text-xs font-medium text-fg-muted">ESOP pool</p>
          <div className="mt-2 font-num text-2xl sm:text-3xl font-semibold text-fg">
            <KineticPct value={cap.totalFd > 0 ? (cap.totalEsopPool / cap.totalFd) * 100 : 0} decimals={1} />
          </div>
          <p className="mt-1.5 text-xs text-fg-muted font-num">
            {fmtNum(cap.vestedOptions)} vested · {fmtNum(cap.unallocatedPool)} unalloc.
          </p>
        </Card>
        <Card className="p-6">
          <p className="text-xs font-medium text-fg-muted">Implied founder value</p>
          <div className="mt-2 font-num text-2xl sm:text-3xl font-semibold text-fg">
            <KineticInrCompact value={(startup.latestValuationInr * founderTotalPct) / 100} />
          </div>
          <p className="mt-1.5 text-xs text-fg-muted font-num">
            At {fmtInrCompact(startup.latestValuationInr)} valuation
          </p>
        </Card>
      </div>

      {/* Interactive Recharts Equity Donut Chart */}
      <Card className="p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.015em] text-fg">Company ownership overview</h2>
            <p className="text-xs text-fg-muted mt-0.5">Hover a slice or card to see exact share counts</p>
          </div>
          <span className="text-xs font-num text-fg-muted">{fmtNum(cap.totalFd)} fully diluted shares</span>
        </div>
        <EquityDonutChart
          totalShares={cap.totalFd}
          segments={[
            { label: "Founders", pct: founderTotalPct, shares: founderTotalShares, color: "var(--chart-1)" },
            { label: "Investors", pct: investorTotalPct, shares: investorTotalShares, color: "var(--chart-2)" },
            { label: "Employee grants", pct: esopGrantedPct, shares: esopGrantedShares, color: "var(--chart-3)" },
            { label: "Unallocated ESOP", pct: esopPoolPct, shares: esopPoolShares, color: "var(--chart-5)" },
          ]}
        />
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Quick Dilution Preview */}
        <Card className="lg:col-span-7 p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold tracking-[-0.015em] text-fg flex items-center gap-2">
                <Calculator className="h-4 w-4 text-accent" />
                Next-Round Dilution Preview
              </h2>
              <p className="text-xs text-fg-muted mt-0.5">
                Interactive preview assuming a 10% post-money unallocated ESOP pool and note conversion.
              </p>
            </div>
            <div className="inline-flex rounded-xl bg-black/[0.045] dark:bg-white/[0.06] p-0.5 text-xs">
              {(
                [
                  { id: "pre_money", label: "Pre-Money Pool" },
                  { id: "post_money", label: "Post-Money Pool" },
                ] as const
              ).map((opt) => {
                const active = poolTiming === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPoolTiming(opt.id)}
                    className={`relative rounded-lg px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                      active ? "text-fg" : "text-fg-muted"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="founder-pool-pill"
                        transition={{ type: "spring", stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-lg bg-surface shadow-2xs"
                      />
                    )}
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-fg-muted">Pre-Money Valuation</span>
                <span className="font-num font-semibold">
                  <KineticInrCompact value={quickPreCr * U.factor} />
                </span>
              </div>
              <input
                type="range"
                aria-label="Quick pre-money valuation in crores"
                min={5}
                max={350}
                step={5}
                value={Math.min(350, quickPreCr)}
                onChange={(e) => setQuickPreCr(Number(e.target.value))}
                className="w-full accent-accent cursor-pointer"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-fg-muted">New capital raised</span>
                <span className="font-num font-semibold">
                  <KineticInrCompact value={quickRaiseCr * U.factor} />
                </span>
              </div>
              <input
                type="range"
                aria-label="Quick raise size in crores"
                min={1}
                max={120}
                step={1}
                value={Math.min(120, quickRaiseCr)}
                onChange={(e) => setQuickRaiseCr(Number(e.target.value))}
                className="w-full accent-accent cursor-pointer"
              />
            </div>
          </div>

          {quickModel && (
            <div className="grid grid-cols-3 gap-2 sm:gap-4 rounded-xl bg-surface-subtle border border-line p-3 sm:p-4 font-num [&>div]:min-w-0 [overflow-wrap:anywhere]">
              <div>
                <p className="text-xs font-medium text-fg-muted">Founders Post</p>
                <div className="text-xl font-semibold mt-1 text-accent">
                  <KineticPct value={founderPostPct} />
                </div>
                <div className="text-xs text-late dark:text-late">
                  <KineticPct value={founderPostPct - founderTotalPct} sign />
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-fg-muted">New Investor</p>
                <div className="text-xl font-semibold mt-1">
                  <KineticPct value={quickModel.investorPct} />
                </div>
                <div className="text-xs text-fg-muted">
                  <KineticPrice value={quickModel.pricePerShareInr} /> / sh
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-fg-muted">Post-Money</p>
                <div className="text-xl font-semibold mt-1">
                  <KineticInrCompact value={quickModel.postMoneyInr} />
                </div>
                <div className="text-[11px] sm:text-xs text-fg-muted">
                  +<KineticInt value={quickModel.poolTopUpShares} /> ESOP
                </div>
              </div>
            </div>
          )}

          {canOpenWorkspace && (
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/startups/${startup.slug}?tab=round`}
                className="btn btn-primary btn-sm"
              >
                <Calculator className="h-3.5 w-3.5" />
                Full round modeler
              </Link>
              <Link
                href={`/startups/${startup.slug}?tab=waterfall`}
                className="btn btn-secondary btn-sm"
              >
                <Layers className="h-3.5 w-3.5" />
                Exit payouts
              </Link>
              <Link
                href={`/startups/${startup.slug}?tab=captable`}
                className="btn btn-secondary btn-sm"
              >
                <PieChart className="h-3.5 w-3.5" />
                Edit cap table
              </Link>
            </div>
          )}
        </Card>

        {/* Founders & ESOP Vesting */}
        <Card className="lg:col-span-5 p-6 space-y-5">
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.015em] text-fg">Founders and ESOP vesting</h2>
            <p className="text-xs text-fg-muted mt-0.5">Current fully diluted breakdown</p>
          </div>

          <div className="space-y-2.5">
            {founderHoldings.map((f) => (
              <div key={f.holder} className="flex items-center justify-between text-xs py-2 border-b border-black/[0.05] dark:border-white/[0.06]">
                <span className="font-medium text-fg">{f.holder}</span>
                <span className="font-num text-fg-secondary">
                  {fmtNum(f.fdShares)} · <strong className="text-accent">{fmtPct(f.fdPct)}</strong>
                </span>
              </div>
            ))}
          </div>

          <div className="space-y-2.5 pt-1">
            <p className="text-xs font-medium">ESOP Pool Allocation ({fmtNum(cap.totalEsopPool)} total)</p>
            <OwnershipSvgBar
              height={10}
              ariaLabel="ESOP pool vesting split"
              segments={[
                { label: "Vested", pct: cap.totalEsopPool > 0 ? (cap.vestedOptions / cap.totalEsopPool) * 100 : 0, color: "var(--chart-1)" },
                { label: "Unvested", pct: cap.totalEsopPool > 0 ? (cap.unvestedOptions / cap.totalEsopPool) * 100 : 0, color: "var(--chart-3)" },
                { label: "Unallocated", pct: cap.totalEsopPool > 0 ? (cap.unallocatedPool / cap.totalEsopPool) * 100 : 0, color: "#b8b4ab" },
              ]}
            />
          </div>
        </Card>
      </div>

      {/* Bottom Governance Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold tracking-tight flex items-center gap-2">
              <FileText className="h-4 w-4 text-accent" />
              Secretarial drafts from your CA/CS
            </h3>
            {canOpenWorkspace && (
              <Link href={`/startups/${startup.slug}?tab=drafts`} className="text-xs font-medium text-accent hover:underline">
                Open Drafts →
              </Link>
            )}
          </div>
          {drafts.length === 0 ? (
            <EmptyState compact kind="documents" title="No drafts yet">Board notices and resolutions you generate show up here.</EmptyState>
          ) : (
            <div className="space-y-2.5">
              {drafts.map((d) => {
                const meta = DRAFT_STATUS_META[(d.status as DraftStatus) ?? "draft"] ?? DRAFT_STATUS_META.draft;
                return (
                  <div
                    key={d.id}
                    className="rounded-xl border border-line p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{d.title}</p>
                      <p className="text-xs text-fg-muted truncate">
                        {d.reviewer ? `Reviewer: ${d.reviewer}` : "Awaiting CA/CS/legal review"}
                      </p>
                    </div>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold tracking-tight flex items-center gap-2">
              <FolderLock className="h-4 w-4 text-accent" />
              Active Investor &amp; Auditor Links
            </h3>
            {canOpenWorkspace && (
              <Link href={`/startups/${startup.slug}?tab=dataroom`} className="text-xs font-medium text-accent hover:underline">
                Manage Room →
              </Link>
            )}
          </div>
          {activeLinks.length === 0 ? (
            <EmptyState compact kind="search" title="No active share links">Create a data-room link when an investor asks for diligence.</EmptyState>
          ) : (
            <div className="space-y-2.5">
              {activeLinks.map((l) => {
                const roleMeta = ROLE_META[l.role as DataRoomRole] ?? ROLE_META.investor;
                return (
                  <div
                    key={l.id}
                    className="rounded-xl border border-line p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="min-w-0 max-w-full text-xs font-semibold truncate">{l.recipientLabel}</p>
                        <Badge tone={roleMeta.tone}>{roleMeta.label}</Badge>
                      </div>
                      <p className="text-xs text-fg-muted">
                        Expires {new Date(l.expiresAt).toLocaleDateString("en-IN")}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Link
                        href={`/share/${l.token}`}
                        className="rounded-lg border border-line p-1.5 text-fg-secondary hover:bg-surface-subtle"
                        aria-label="Preview link"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={revokingId === l.id}
                        onClick={() => revokeLink(l.id, l.recipientLabel)}
                      >
                        <Ban className="h-3 w-3" />
                        Revoke
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      <NoticeBanner tone="amber" title="Planning view">
        These figures are models, not advice. Review final term sheets, cap-table schedules and secretarial drafts with your company secretary, chartered accountant and legal counsel before signing.
      </NoticeBanner>
    </div>
  );
}
