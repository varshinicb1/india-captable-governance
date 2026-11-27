"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, FileText, FolderLock, Search, UserRound } from "lucide-react";
import type { StartupRow } from "@/lib/queries";
import { fmtInrCompact, fmtNum, fmtPct } from "@/lib/format";
import { Badge, Card, Input, NoticeBanner } from "@/components/ui/primitives";
import { OwnershipSvgBar } from "@/components/ui/equity-charts";
import { KineticInrCompact, KineticInt } from "@/components/ui/kinetic-number";

export interface FirmClientSummary {
  startup: StartupRow;
  totalFd: number;
  founderPct: number;
  investorPct: number;
  esopPct: number;
  esopTotalShares: number;
  unconvertedNotesCount: number;
  unconvertedNotesInr: number;
  instrumentCount: number;
  draftCount: number;
  pendingReviewDrafts: number;
  activeLinksCount: number;
}

interface Props {
  firm: { name: string; city: string; registrationNote: string } | null;
  clients: FirmClientSummary[];
}

export function FirmDashboard({ firm, clients }: Props) {
  const [query, setQuery] = useState("");
  const [stageFilter, setStageFilter] = useState("all");

  const stages = useMemo(() => ["all", ...new Set(clients.map((c) => c.startup.stage))], [clients]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return clients.filter((c) => {
      if (stageFilter !== "all" && c.startup.stage !== stageFilter) return false;
      if (!q) return true;
      return (
        c.startup.name.toLowerCase().includes(q) ||
        c.startup.sector.toLowerCase().includes(q) ||
        c.startup.city.toLowerCase().includes(q) ||
        c.startup.cin.toLowerCase().includes(q)
      );
    });
  }, [clients, query, stageFilter]);

  const totalValuation = clients.reduce((a, c) => a + c.startup.latestValuationInr, 0);
  const totalPendingDrafts = clients.reduce((a, c) => a + c.pendingReviewDrafts, 0);
  const totalActiveLinks = clients.reduce((a, c) => a + c.activeLinksCount, 0);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-8 py-10 space-y-8">
      {/* Editorial Practice Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0f766e] dark:text-[#14b8a6]">
            Multi-Client CA / CS Practice · {firm?.city ?? "Bengaluru · Mumbai"}
          </p>
          <h1 className="font-editorial text-4xl sm:text-[46px] leading-[1.05] text-[#141413] dark:text-[#f5f4f0]">
            {firm?.name?.replace(" (Synthetic Demo)", "") ?? "Mehta & Kulkarni CA/CS Associates"}
          </h1>
          <p className="text-sm text-[#52514c] dark:text-[#98a1ab] max-w-2xl leading-relaxed">
            Cap-table ledgers, CCPS/CCD/iSAFE dilution modeling, exit waterfalls, Companies Act secretarial drafts, and watermarked diligence rooms across Indian startup entities.
          </p>
        </div>
        <div className="shrink-0">
          <Badge tone="neutral">Synthetic Demo Portfolio</Badge>
        </div>
      </div>

      {/* Executive KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670] dark:text-[#76808c]">
            Managed Entities
          </p>
          <p className="mt-2 font-num text-3xl font-semibold text-[#141413] dark:text-[#f5f4f0]">
            <KineticInt value={clients.length} />
          </p>
          <p className="mt-1.5 text-xs text-[#787670] dark:text-[#8c96a2]">KA · TN · MH · TG jurisdictions</p>
        </Card>

        <Card className="p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670] dark:text-[#76808c]">
            Aggregate Valuation
          </p>
          <p className="mt-2 font-num text-3xl font-semibold text-[#0f766e] dark:text-[#2dd4bf]">
            <KineticInrCompact value={totalValuation} />
          </p>
          <p className="mt-1.5 text-xs text-[#787670] dark:text-[#8c96a2]">Seed through Series B synthetic</p>
        </Card>

        <Card className="p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670] dark:text-[#76808c]">
            Drafts Awaiting Review
          </p>
          <p className="mt-2 font-num text-3xl font-semibold text-[#141413] dark:text-[#f5f4f0]">
            <KineticInt value={totalPendingDrafts} />
          </p>
          <p className="mt-1.5 text-xs text-[#787670] dark:text-[#8c96a2]">Requires qualified CA/CS sign-off</p>
        </Card>

        <Card className="p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670] dark:text-[#76808c]">
            Active Data-Room Links
          </p>
          <p className="mt-2 font-num text-3xl font-semibold text-[#141413] dark:text-[#f5f4f0]">
            <KineticInt value={totalActiveLinks} />
          </p>
          <p className="mt-1.5 text-xs text-[#787670] dark:text-[#8c96a2]">Watermarked &amp; revocable</p>
        </Card>
      </div>

      {/* Calm Refined Governance Disclosure */}
      <NoticeBanner tone="amber" title="Synthetic Demonstration Workspace — Mandatory Qualified CA/CS Human Review">
        All 5 entities, CIN placeholders, valuations, and stakeholders are fictional demo records. Secretarial notices, resolutions, minutes, and MCA checklists (PAS-3, MGT-14, SH-7, SH-4) are unexecuted drafts — not legal advice or completed regulatory filings.
      </NoticeBanner>

      {/* Search & Stage Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="relative max-w-sm w-full">
          <Search className="h-4 w-4 text-[#8c8a84] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by company, sector, city, or CIN…"
            className="pl-10"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {stages.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStageFilter(st)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                stageFilter === st
                  ? "bg-[#141413] text-white dark:bg-[#f5f4f0] dark:text-[#0a0c0f]"
                  : "bg-white dark:bg-[#12161c] border border-black/[0.08] dark:border-white/[0.08] text-[#52514c] dark:text-[#a8b0ba] hover:bg-[#f2f0eb] dark:hover:bg-white/[0.05]"
              }`}
            >
              {st === "all" ? "All Stages" : st}
            </button>
          ))}
        </div>
      </div>

      {/* Portfolio Cards with Mini SVG Ownership Bar */}
      {filtered.length === 0 ? (
        <Card className="p-12 text-center space-y-2">
          <p className="text-sm font-medium">No client entities match your filter.</p>
          <p className="text-xs text-[#787670]">Try clearing the search query or selecting All Stages.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filtered.map((c) => (
            <Card
              key={c.startup.id}
              className="p-6 flex flex-col justify-between gap-5 hover:border-black/20 dark:hover:border-white/20 transition-colors"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/startups/${c.startup.slug}`}
                        className="font-editorial text-2xl leading-tight text-[#141413] dark:text-[#f5f4f0] hover:text-[#0f766e] dark:hover:text-[#2dd4bf] transition"
                      >
                        {c.startup.name}
                      </Link>
                      <Badge tone="blue">{c.startup.stage}</Badge>
                    </div>
                    <p className="text-[11px] font-num text-[#787670] dark:text-[#76808c] mt-1">
                      {c.startup.cin} · {c.startup.city}, {c.startup.state}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-num text-lg font-semibold text-[#141413] dark:text-[#f5f4f0]">
                      {fmtInrCompact(c.startup.latestValuationInr)}
                    </p>
                    <p className="text-[11px] text-[#787670] dark:text-[#76808c]">{c.startup.sector}</p>
                  </div>
                </div>

                <p className="text-xs text-[#52514c] dark:text-[#a8b0ba] leading-relaxed">{c.startup.summary}</p>

                {/* Mini Stacked SVG Ownership Bar */}
                <div className="rounded-xl bg-[#f8f7f4] dark:bg-[#0e1116] border border-black/[0.05] dark:border-white/[0.06] p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[#52514c] dark:text-[#a8b0ba]">Fully Diluted Split</span>
                    <span className="font-num text-[#787670] dark:text-[#8c96a2]">{fmtNum(c.totalFd)} shares</span>
                  </div>
                  <OwnershipSvgBar
                    height={8}
                    showLegend={false}
                    ariaLabel={`${c.startup.name} ownership split`}
                    segments={[
                      { label: "Founders", pct: c.founderPct, color: "#0f766e" },
                      { label: "Investors", pct: c.investorPct, color: "#334155" },
                      { label: "ESOP Pool", pct: c.esopPct, color: "#c27803" },
                    ]}
                  />
                  <div className="flex items-center justify-between text-[11px] font-num text-[#52514c] dark:text-[#98a1ab] pt-0.5">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-[#0f766e]" />
                      Founders {fmtPct(c.founderPct, 1)}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-[#334155] dark:bg-slate-400" />
                      Investors {fmtPct(c.investorPct, 1)}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-[#c27803]" />
                      ESOP {fmtPct(c.esopPct, 1)}
                    </span>
                  </div>
                </div>

                {/* Next Governance Workflow Item */}
                <div className="flex items-center justify-between gap-3 text-xs text-[#52514c] dark:text-[#a8b0ba]">
                  <span className="truncate">
                    <span className="font-semibold text-[#141413] dark:text-[#f5f4f0]">Next:</span> {c.startup.nextAction}
                  </span>
                  {c.unconvertedNotesCount > 0 && (
                    <Badge tone="violet" className="shrink-0 font-num">
                      {fmtInrCompact(c.unconvertedNotesInr)} notes
                    </Badge>
                  )}
                </div>
              </div>

              {/* Card Footer Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-black/[0.06] dark:border-white/[0.07]">
                <div className="flex items-center gap-4 text-[11px] text-[#787670] dark:text-[#8c96a2]">
                  <span className="inline-flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5" /> {c.pendingReviewDrafts} open draft{c.pendingReviewDrafts === 1 ? "" : "s"}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <FolderLock className="h-3.5 w-3.5" /> {c.activeLinksCount} active link{c.activeLinksCount === 1 ? "" : "s"}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <Link
                    href={`/founder/${c.startup.slug}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.09] dark:border-white/[0.1] px-3 py-1.5 text-xs font-medium text-[#3b3a36] dark:text-[#c7cdd6] hover:bg-[#f2f0eb] dark:hover:bg-white/[0.05] transition"
                  >
                    <UserRound className="h-3.5 w-3.5" />
                    Founder
                  </Link>
                  <Link
                    href={`/startups/${c.startup.slug}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f766e] dark:bg-[#14b8a6] text-white dark:text-[#071312] px-3.5 py-1.5 text-xs font-semibold hover:bg-[#115e59] dark:hover:bg-[#2dd4bf] transition"
                  >
                    Open Ledger
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
