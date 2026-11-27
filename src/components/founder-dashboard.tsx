"use client";

import { useMemo, useState } from "react";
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
import { EquityDonutChart, OwnershipSvgBar } from "@/components/ui/equity-charts";
import { KineticInrCompact, KineticInt, KineticPct, KineticPrice } from "@/components/ui/kinetic-number";

interface Props {
  startup: StartupRow;
  instruments: InstrumentRow[];
  drafts: DraftRow[];
  shareLinks: (ShareLinkRow & { state: LinkState })[];
}

export function FounderDashboard({ startup, instruments, drafts, shareLinks: initialLinks }: Props) {
  const [links, setLinks] = useState(initialLinks);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [quickRaiseCr, setQuickRaiseCr] = useState(Math.max(5, Math.round((startup.latestValuationInr || 300_000_000) / 4e7)));
  const [quickPreCr, setQuickPreCr] = useState(Math.max(15, Math.round((startup.latestValuationInr || 300_000_000) / 1e7)));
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
        preMoneyInr: Math.max(1, quickPreCr) * 1e7,
        investmentInr: Math.max(0, quickRaiseCr) * 1e7,
        targetPoolPct: 10,
        poolTiming,
        investorName: "Next Round Lead (synthetic)",
        seriesLabel: "Next Round",
        convertNotes: true,
      });
    } catch {
      return null;
    }
  }, [domainInstruments, quickPreCr, quickRaiseCr, poolTiming]);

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
    <div className="mx-auto max-w-6xl px-4 sm:px-8 py-10 space-y-8">
      {/* Editorial Founder Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0f766e] dark:text-[#14b8a6]">
            Founder View · {startup.founderName}
          </p>
          <h1 className="font-editorial text-4xl sm:text-[46px] leading-[1.05] text-[#141413] dark:text-[#f5f4f0]">
            {startup.name}
          </h1>
          <p className="text-xs text-[#787670] dark:text-[#8c96a2]">
            <span className="font-num">{startup.cin}</span> · {startup.stage} · {startup.city}, {startup.state}
          </p>
        </div>

        <Link
          href={`/startups/${startup.slug}`}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f766e] dark:bg-[#14b8a6] text-white dark:text-[#071312] px-4 py-2.5 text-xs font-semibold hover:bg-[#115e59] dark:hover:bg-[#2dd4bf] transition shrink-0"
        >
          Open Full Governance Ledger
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Executive Kinetic Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670]">Founders FD Stake</p>
          <p className="mt-2 font-num text-3xl font-semibold text-[#0f766e] dark:text-[#2dd4bf]">
            <KineticPct value={founderTotalPct} />
          </p>
          <p className="mt-1.5 text-xs text-[#787670]">{founderHoldings.length} founding holders</p>
        </Card>
        <Card className="p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670]">Investors FD Stake</p>
          <p className="mt-2 font-num text-3xl font-semibold text-[#141413] dark:text-[#f5f4f0]">
            <KineticPct value={investorTotalPct} />
          </p>
          <p className="mt-1.5 text-xs text-[#787670] font-num">
            {cap.unconvertedNotes.length > 0 ? `+ ${fmtInrCompact(cap.unconvertedNotesInr)} open notes` : "No unconverted notes"}
          </p>
        </Card>
        <Card className="p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670]">ESOP Pool Health</p>
          <p className="mt-2 font-num text-3xl font-semibold text-[#141413] dark:text-[#f5f4f0]">
            <KineticPct value={cap.totalFd > 0 ? (cap.totalEsopPool / cap.totalFd) * 100 : 0} decimals={1} />
          </p>
          <p className="mt-1.5 text-xs text-[#787670] font-num">
            {fmtNum(cap.vestedOptions)} vested · {fmtNum(cap.unallocatedPool)} unalloc.
          </p>
        </Card>
        <Card className="p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670]">Implied Founder Value</p>
          <p className="mt-2 font-num text-3xl font-semibold text-[#141413] dark:text-[#f5f4f0]">
            <KineticInrCompact value={(startup.latestValuationInr * founderTotalPct) / 100} />
          </p>
          <p className="mt-1.5 text-xs text-[#787670] font-num">
            At {fmtInrCompact(startup.latestValuationInr)} valuation
          </p>
        </Card>
      </div>

      {/* Interactive Recharts Equity Donut Chart */}
      <Card className="p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-editorial text-2xl text-[#141413] dark:text-[#f5f4f0]">Company Ownership Overview</h2>
            <p className="text-xs text-[#787670] mt-0.5">Hover any slice or card to focus exact share counts</p>
          </div>
          <span className="text-xs font-num text-[#787670]">{fmtNum(cap.totalFd)} fully diluted shares</span>
        </div>
        <EquityDonutChart
          totalShares={cap.totalFd}
          segments={[
            { label: "Founders", pct: founderTotalPct, shares: founderTotalShares, color: "#0f766e" },
            { label: "Investors", pct: investorTotalPct, shares: investorTotalShares, color: "#334155" },
            { label: "Employee Grants", pct: esopGrantedPct, shares: esopGrantedShares, color: "#c27803" },
            { label: "Unallocated ESOP", pct: esopPoolPct, shares: esopPoolShares, color: "#94a3b8" },
          ]}
        />
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Quick Dilution Preview */}
        <Card className="lg:col-span-7 p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-editorial text-2xl text-[#141413] dark:text-[#f5f4f0] flex items-center gap-2">
                <Calculator className="h-4 w-4 text-[#0f766e] dark:text-[#14b8a6]" />
                Next-Round Dilution Preview
              </h2>
              <p className="text-xs text-[#787670] mt-0.5">
                Interactive preview assuming a 10% post-money unallocated ESOP pool and note conversion.
              </p>
            </div>
            <div className="inline-flex rounded-xl bg-black/[0.045] dark:bg-white/[0.06] p-0.5 text-[11px]">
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
                      active ? "text-[#141413] dark:text-[#f5f4f0]" : "text-[#787670]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="founder-pool-pill"
                        transition={{ type: "spring", stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-lg bg-white dark:bg-[#1a2029] shadow-2xs"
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
                <span className="text-[#787670]">Pre-Money Valuation</span>
                <span className="font-num font-semibold">
                  <KineticInrCompact value={quickPreCr * 1e7} />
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
                className="w-full accent-[#0f766e] dark:accent-[#14b8a6] cursor-pointer"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-[#787670]">New Capital Raised</span>
                <span className="font-num font-semibold">
                  <KineticInrCompact value={quickRaiseCr * 1e7} />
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
                className="w-full accent-[#0f766e] dark:accent-[#14b8a6] cursor-pointer"
              />
            </div>
          </div>

          {quickModel && (
            <div className="grid grid-cols-3 gap-3 rounded-xl bg-[#f8f7f4] dark:bg-[#0e1116] border border-black/[0.06] dark:border-white/[0.07] p-4 font-num">
              <div>
                <p className="text-[10px] font-sans uppercase tracking-wider text-[#787670]">Founders Post</p>
                <p className="text-xl font-semibold mt-1 text-[#0f766e] dark:text-[#2dd4bf]">
                  <KineticPct value={founderPostPct} />
                </p>
                <p className="text-[11px] text-rose-600 dark:text-rose-400">
                  <KineticPct value={founderPostPct - founderTotalPct} sign />
                </p>
              </div>
              <div>
                <p className="text-[10px] font-sans uppercase tracking-wider text-[#787670]">New Investor</p>
                <p className="text-xl font-semibold mt-1">
                  <KineticPct value={quickModel.investorPct} />
                </p>
                <p className="text-[11px] text-[#787670]">
                  <KineticPrice value={quickModel.pricePerShareInr} /> / sh
                </p>
              </div>
              <div>
                <p className="text-[10px] font-sans uppercase tracking-wider text-[#787670]">Post-Money</p>
                <p className="text-xl font-semibold mt-1">
                  <KineticInrCompact value={quickModel.postMoneyInr} />
                </p>
                <p className="text-[11px] text-[#787670]">
                  +<KineticInt value={quickModel.poolTopUpShares} /> ESOP
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Link
              href={`/startups/${startup.slug}?tab=round`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#141413] dark:bg-[#f5f4f0] text-white dark:text-[#0a0c0f] px-3.5 py-2 text-xs font-medium hover:opacity-90 transition"
            >
              <Calculator className="h-3.5 w-3.5" />
              Full Round Modeler
            </Link>
            <Link
              href={`/startups/${startup.slug}?tab=waterfall`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.1] dark:border-white/[0.1] px-3.5 py-2 text-xs font-medium hover:bg-[#f2f0eb] dark:hover:bg-white/[0.05] transition"
            >
              <Layers className="h-3.5 w-3.5" />
              Exit Payouts
            </Link>
            <Link
              href={`/startups/${startup.slug}?tab=captable`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.1] dark:border-white/[0.1] px-3.5 py-2 text-xs font-medium hover:bg-[#f2f0eb] dark:hover:bg-white/[0.05] transition"
            >
              <PieChart className="h-3.5 w-3.5" />
              Edit Cap Table
            </Link>
          </div>
        </Card>

        {/* Founders & ESOP Vesting */}
        <Card className="lg:col-span-5 p-6 space-y-5">
          <div>
            <h2 className="font-editorial text-2xl text-[#141413] dark:text-[#f5f4f0]">Founders &amp; ESOP Vesting</h2>
            <p className="text-xs text-[#787670] mt-0.5">Current fully diluted breakdown</p>
          </div>

          <div className="space-y-2.5">
            {founderHoldings.map((f) => (
              <div key={f.holder} className="flex items-center justify-between text-xs py-2 border-b border-black/[0.05] dark:border-white/[0.06]">
                <span className="font-medium text-[#141413] dark:text-[#f5f4f0]">{f.holder}</span>
                <span className="font-num text-[#52514c] dark:text-[#a8b0ba]">
                  {fmtNum(f.fdShares)} · <strong className="text-[#0f766e] dark:text-[#2dd4bf]">{fmtPct(f.fdPct)}</strong>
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
                { label: "Vested", pct: cap.totalEsopPool > 0 ? (cap.vestedOptions / cap.totalEsopPool) * 100 : 0, color: "#0f766e" },
                { label: "Unvested", pct: cap.totalEsopPool > 0 ? (cap.unvestedOptions / cap.totalEsopPool) * 100 : 0, color: "#c27803" },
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
              <FileText className="h-4 w-4 text-[#0f766e] dark:text-[#14b8a6]" />
              Secretarial Drafts from CA/CS Team
            </h3>
            <Link href={`/startups/${startup.slug}?tab=drafts`} className="text-xs font-medium text-[#0f766e] dark:text-[#2dd4bf] hover:underline">
              Open Drafts →
            </Link>
          </div>
          {drafts.length === 0 ? (
            <p className="text-xs text-[#787670] py-4">No drafts yet.</p>
          ) : (
            <div className="space-y-2.5">
              {drafts.map((d) => {
                const meta = DRAFT_STATUS_META[(d.status as DraftStatus) ?? "draft"] ?? DRAFT_STATUS_META.draft;
                return (
                  <div
                    key={d.id}
                    className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{d.title}</p>
                      <p className="text-[11px] text-[#787670] truncate">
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
              <FolderLock className="h-4 w-4 text-[#0f766e] dark:text-[#14b8a6]" />
              Active Investor &amp; Auditor Links
            </h3>
            <Link href={`/startups/${startup.slug}?tab=dataroom`} className="text-xs font-medium text-[#0f766e] dark:text-[#2dd4bf] hover:underline">
              Manage Room →
            </Link>
          </div>
          {activeLinks.length === 0 ? (
            <p className="text-xs text-[#787670] py-4">No active external share links right now.</p>
          ) : (
            <div className="space-y-2.5">
              {activeLinks.map((l) => {
                const roleMeta = ROLE_META[l.role as DataRoomRole] ?? ROLE_META.investor;
                return (
                  <div
                    key={l.id}
                    className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-semibold truncate">{l.recipientLabel}</p>
                        <Badge tone={roleMeta.tone}>{roleMeta.label}</Badge>
                      </div>
                      <p className="text-[11px] text-[#787670]">
                        Expires {new Date(l.expiresAt).toLocaleDateString("en-IN")}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Link
                        href={`/share/${l.token}`}
                        className="rounded-lg border border-black/[0.1] dark:border-white/[0.1] p-1.5 text-[#52514c] dark:text-[#a8b0ba] hover:bg-[#f2f0eb] dark:hover:bg-white/[0.06]"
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

      <NoticeBanner tone="amber" title="Illustrative Founder Planning View — Synthetic Demo Data">
        Figures shown are synthetic models. Share final term sheets, cap-table schedules, and secretarial drafts with your practicing CS/CA and legal counsel before execution.
      </NoticeBanner>
    </div>
  );
}
