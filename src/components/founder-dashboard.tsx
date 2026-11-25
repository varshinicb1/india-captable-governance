"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Ban, Building2, Calculator, ExternalLink, FileText, FolderLock, Layers, PieChart, ShieldCheck } from "lucide-react";
import { buildCapTable } from "@/lib/domain/captable";
import { modelRound, type PoolTiming } from "@/lib/domain/round";
import type { Instrument, InstrumentKind } from "@/lib/domain/types";
import { DRAFT_STATUS_META, type DraftStatus } from "@/lib/drafts";
import { ROLE_META, type DataRoomRole, type LinkState } from "@/lib/dataroom";
import type { DraftRow, InstrumentRow, ShareLinkRow, StartupRow } from "@/lib/queries";
import { fmtInrCompact, fmtNum, fmtPct } from "@/lib/format";
import { Badge, Button, Card, NoticeBanner } from "@/components/ui/primitives";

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
  const investorTotalPct = cap.holdings.filter((h) => h.holderType === "investor").reduce((a, h) => a + h.fdPct, 0);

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

  const revokeLink = async (id: string) => {
    setRevokingId(id);
    try {
      const res = await fetch(`/api/links/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "revoke" }),
      });
      if (res.ok) {
        setLinks((prev) => prev.map((l) => (l.id === id ? { ...l, state: "revoked", revokedAt: new Date() } : l)));
      }
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Founder Hero */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#0071e3] dark:text-[#2997ff]">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Startup Founder View · {startup.founderName}</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            {startup.name}
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            <span className="font-mono">{startup.cin}</span> · {startup.stage} · {startup.city}, {startup.state}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition"
          >
            <Building2 className="h-3.5 w-3.5" />
            CA/CS Firm Overview
          </Link>
          <Link
            href={`/startups/${startup.slug}`}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3] dark:bg-[#2997ff] text-white dark:text-zinc-950 px-4 py-2 text-xs font-medium hover:bg-[#0060c2] transition"
          >
            Open Full Governance Ledger
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      <NoticeBanner tone="amber" title="Founder Planning View — Synthetic Demo Data">
        Numbers shown are illustrative synthetic demo models. Share all final term sheets, cap-table schedules, and secretarial drafts with your practicing CS/CA and corporate counsel before signing or filing.
      </NoticeBanner>

      {/* Top Executive KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Founders Fully Diluted Stake</p>
          <p className="mt-1.5 text-3xl font-semibold tracking-tight tabular-nums text-[#0071e3] dark:text-[#2997ff]">
            {fmtPct(founderTotalPct)}
          </p>
          <p className="mt-1 text-xs text-zinc-500 tabular-nums">{founderHoldings.length} founding equity holders</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Investors Fully Diluted Stake</p>
          <p className="mt-1.5 text-3xl font-semibold tracking-tight tabular-nums">{fmtPct(investorTotalPct)}</p>
          <p className="mt-1 text-xs text-zinc-500 tabular-nums">
            {cap.unconvertedNotes.length > 0
              ? `+ ${fmtInrCompact(cap.unconvertedNotesInr)} unconverted notes`
              : "No unconverted notes"}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">ESOP Pool Health</p>
          <p className="mt-1.5 text-3xl font-semibold tracking-tight tabular-nums">
            {fmtPct(cap.totalFd > 0 ? (cap.totalEsopPool / cap.totalFd) * 100 : 0, 1)}
          </p>
          <p className="mt-1 text-xs text-zinc-500 tabular-nums">
            {fmtNum(cap.vestedOptions)} vested · {fmtNum(cap.unallocatedPool)} unallocated
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Latest Valuation (Synthetic)</p>
          <p className="mt-1.5 text-3xl font-semibold tracking-tight tabular-nums">
            {fmtInrCompact(startup.latestValuationInr)}
          </p>
          <p className="mt-1 text-xs text-zinc-500 tabular-nums">
            Implied founder stake: {fmtInrCompact((startup.latestValuationInr * founderTotalPct) / 100)}
          </p>
        </Card>
      </div>

      {/* Main Grid: Quick Dilution Preview + ESOP & Founder Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Quick Round Dilution Preview */}
        <Card className="lg:col-span-7 p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold tracking-tight flex items-center gap-2">
                <Calculator className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
                Quick Next-Round Dilution Preview
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Slide pre-money &amp; raise size (with a 10% target ESOP pool &amp; note conversion) to gauge founder dilution instantly.
              </p>
            </div>
            <div className="inline-flex rounded-full bg-zinc-100 dark:bg-zinc-900 p-0.5 border border-zinc-200 dark:border-zinc-800 text-[11px]">
              <button
                type="button"
                onClick={() => setPoolTiming("pre_money")}
                className={`rounded-full px-2.5 py-1 font-medium cursor-pointer ${
                  poolTiming === "pre_money" ? "bg-white dark:bg-zinc-800 shadow-xs" : "text-zinc-500"
                }`}
              >
                Pre-Money Pool
              </button>
              <button
                type="button"
                onClick={() => setPoolTiming("post_money")}
                className={`rounded-full px-2.5 py-1 font-medium cursor-pointer ${
                  poolTiming === "post_money" ? "bg-white dark:bg-zinc-800 shadow-xs" : "text-zinc-500"
                }`}
              >
                Post-Money Pool
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-zinc-500">Pre-Money Valuation</span>
                <span className="font-semibold tabular-nums">₹{quickPreCr} Cr</span>
              </div>
              <input
                type="range"
                aria-label="Quick pre-money valuation in crores"
                min={5}
                max={350}
                step={5}
                value={Math.min(350, quickPreCr)}
                onChange={(e) => setQuickPreCr(Number(e.target.value))}
                className="w-full accent-[#0071e3] cursor-pointer"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-zinc-500">New Capital Raised</span>
                <span className="font-semibold tabular-nums">₹{quickRaiseCr} Cr</span>
              </div>
              <input
                type="range"
                aria-label="Quick raise size in crores"
                min={1}
                max={120}
                step={1}
                value={Math.min(120, quickRaiseCr)}
                onChange={(e) => setQuickRaiseCr(Number(e.target.value))}
                className="w-full accent-[#0071e3] cursor-pointer"
              />
            </div>
          </div>

          {quickModel && (
            <div className="grid grid-cols-3 gap-3 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200/80 dark:border-zinc-800 p-4 tabular-nums">
              <div>
                <p className="text-[11px] text-zinc-500">Founders After Round</p>
                <p className="text-xl font-semibold mt-0.5">{fmtPct(founderPostPct)}</p>
                <p className="text-[11px] text-rose-600 dark:text-rose-400">
                  {(founderPostPct - founderTotalPct).toFixed(2)} pts dilution
                </p>
              </div>
              <div>
                <p className="text-[11px] text-zinc-500">New Investor Gets</p>
                <p className="text-xl font-semibold mt-0.5">{fmtPct(quickModel.investorPct)}</p>
                <p className="text-[11px] text-zinc-500">at ₹{quickModel.pricePerShareInr.toFixed(2)} / sh</p>
              </div>
              <div>
                <p className="text-[11px] text-zinc-500">Post-Money Valuation</p>
                <p className="text-xl font-semibold mt-0.5">{fmtInrCompact(quickModel.postMoneyInr)}</p>
                <p className="text-[11px] text-zinc-500">+{fmtNum(quickModel.poolTopUpShares)} ESOP top-up</p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Link
              href={`/startups/${startup.slug}?tab=round`}
              className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 px-3.5 py-1.5 text-xs font-medium hover:opacity-90 transition"
            >
              <Calculator className="h-3.5 w-3.5" />
              Full Round Modeler
            </Link>
            <Link
              href={`/startups/${startup.slug}?tab=waterfall`}
              className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-zinc-800 px-3.5 py-1.5 text-xs font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 transition"
            >
              <Layers className="h-3.5 w-3.5" />
              Simulate Exit Payouts
            </Link>
            <Link
              href={`/startups/${startup.slug}?tab=captable`}
              className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-zinc-800 px-3.5 py-1.5 text-xs font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 transition"
            >
              <PieChart className="h-3.5 w-3.5" />
              Edit Cap Table
            </Link>
          </div>
        </Card>

        {/* Founder Equity & ESOP Vesting Breakdown */}
        <Card className="lg:col-span-5 p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold tracking-tight">Founders &amp; ESOP Vesting</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">Current fully diluted breakdown</p>
          </div>

          <div className="space-y-2.5 tabular-nums">
            {founderHoldings.map((f) => (
              <div key={f.holder} className="flex items-center justify-between text-xs py-1.5 border-b border-zinc-200/60 dark:border-zinc-800/60">
                <span className="font-medium text-zinc-900 dark:text-zinc-100">{f.holder}</span>
                <span className="text-zinc-600 dark:text-zinc-300">
                  {fmtNum(f.fdShares)} sh · <strong>{fmtPct(f.fdPct)}</strong>
                </span>
              </div>
            ))}
          </div>

          <div className="space-y-2 pt-1">
            <div className="flex justify-between text-xs">
              <span className="font-medium">ESOP Pool Allocation ({fmtNum(cap.totalEsopPool)} total)</span>
            </div>
            <div className="h-3 w-full rounded-full overflow-hidden bg-zinc-100 dark:bg-zinc-800 flex">
              {cap.totalEsopPool > 0 && (
                <>
                  <div
                    className="bg-emerald-500 h-full"
                    style={{ width: `${(cap.vestedOptions / cap.totalEsopPool) * 100}%` }}
                    title={`Vested: ${fmtNum(cap.vestedOptions)}`}
                  />
                  <div
                    className="bg-amber-400 h-full"
                    style={{ width: `${(cap.unvestedOptions / cap.totalEsopPool) * 100}%` }}
                    title={`Unvested: ${fmtNum(cap.unvestedOptions)}`}
                  />
                  <div
                    className="bg-zinc-400 dark:bg-zinc-600 h-full"
                    style={{ width: `${(cap.unallocatedPool / cap.totalEsopPool) * 100}%` }}
                    title={`Unallocated: ${fmtNum(cap.unallocatedPool)}`}
                  />
                </>
              )}
            </div>
            <div className="flex flex-wrap gap-3 text-[11px] text-zinc-500 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" /> Vested {fmtNum(cap.vestedOptions)}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-400" /> Unvested {fmtNum(cap.unvestedOptions)}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-zinc-400" /> Unallocated {fmtNum(cap.unallocatedPool)}
              </span>
            </div>
          </div>
        </Card>
      </div>

      {/* Bottom Row: Secretarial Drafts + Active Data Room Links */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold tracking-tight flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
              Secretarial Drafts from Your CA/CS Team
            </h3>
            <Link href={`/startups/${startup.slug}?tab=drafts`} className="text-xs font-medium text-[#0071e3] dark:text-[#2997ff] hover:underline">
              Open Drafts →
            </Link>
          </div>
          {drafts.length === 0 ? (
            <p className="text-xs text-zinc-500 py-4">No drafts yet.</p>
          ) : (
            <div className="space-y-2.5">
              {drafts.map((d) => {
                const meta = DRAFT_STATUS_META[(d.status as DraftStatus) ?? "draft"] ?? DRAFT_STATUS_META.draft;
                return (
                  <div
                    key={d.id}
                    className="rounded-xl border border-zinc-200/70 dark:border-zinc-800 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{d.title}</p>
                      <p className="text-[11px] text-zinc-500 truncate">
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

        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold tracking-tight flex items-center gap-2">
              <FolderLock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Active Investor &amp; Auditor Data-Room Links
            </h3>
            <Link href={`/startups/${startup.slug}?tab=dataroom`} className="text-xs font-medium text-[#0071e3] dark:text-[#2997ff] hover:underline">
              Manage Room →
            </Link>
          </div>
          {activeLinks.length === 0 ? (
            <p className="text-xs text-zinc-500 py-4">No active external share links right now.</p>
          ) : (
            <div className="space-y-2.5">
              {activeLinks.map((l) => {
                const roleMeta = ROLE_META[l.role as DataRoomRole] ?? ROLE_META.investor;
                return (
                  <div
                    key={l.id}
                    className="rounded-xl border border-zinc-200/70 dark:border-zinc-800 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-semibold truncate">{l.recipientLabel}</p>
                        <Badge tone={roleMeta.tone}>{roleMeta.label}</Badge>
                      </div>
                      <p className="text-[11px] text-zinc-500">
                        Expires {new Date(l.expiresAt).toLocaleDateString("en-IN")}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Link
                        href={`/share/${l.token}`}
                        className="rounded-full border border-zinc-200 dark:border-zinc-800 p-1.5 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        aria-label="Preview link"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={revokingId === l.id}
                        onClick={() => revokeLink(l.id)}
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
    </div>
  );
}
