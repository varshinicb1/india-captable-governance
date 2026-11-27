"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, FileText, FolderLock, Search, UserRound } from "lucide-react";
import type { StartupRow } from "@/lib/queries";
import { fmtInrCompact, fmtNum, fmtPct } from "@/lib/format";
import { Badge, Card, Input } from "@/components/ui/primitives";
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
      {/* Authoritative Apple / Mercury Practice Header with 3D Blender Scene */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-7 space-y-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#059669] dark:text-[#10b981]">
            Multi-Client CA / CS Practice · {firm?.city ?? "Bengaluru · Mumbai"}
          </p>
          <h1 className="text-3xl sm:text-[36px] font-semibold tracking-[-0.03em] leading-[1.1] text-[#111113] dark:text-[#fafafa]">
            {firm?.name?.replace(" (Synthetic Demo)", "") ?? "Mehta & Kulkarni CA/CS Associates"}
          </h1>
          <p className="text-sm text-[#52525b] dark:text-[#a1a1aa] max-w-2xl leading-relaxed">
            Cap-table ledgers, CCPS/CCD/iSAFE dilution modeling, exit waterfalls, Companies Act secretarial drafts, and watermarked diligence rooms across Indian startup entities.
          </p>
        </div>
        <div className="lg:col-span-5">
          <div className="relative overflow-hidden rounded-2xl border border-black/[0.08] dark:border-white/[0.1] bg-[#0b101b] shadow-[0_20px_50px_-24px_rgba(0,0,0,0.45)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/scenes/hero.png"
              alt="3D equity cap-table growth pillars"
              className="aspect-[16/9] w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent px-4 py-2.5 flex items-center justify-between text-[11px] font-medium text-white/90">
              <span>Equity &amp; Waterfall Ledger</span>
              <span className="font-num text-white/70">INR · MCA</span>
            </div>
          </div>
        </div>
      </div>

      {/* Executive KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#71717a]">
            Managed Entities
          </p>
          <p className="mt-2 font-num text-3xl font-semibold text-[#111113] dark:text-[#fafafa]">
            <KineticInt value={clients.length} />
          </p>
          <p className="mt-1.5 text-xs text-[#71717a]">KA · TN · MH · TG jurisdictions</p>
        </Card>

        <Card className="p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#71717a]">
            Aggregate Valuation
          </p>
          <p className="mt-2 font-num text-3xl font-semibold text-[#059669] dark:text-[#10b981]">
            <KineticInrCompact value={totalValuation} />
          </p>
          <p className="mt-1.5 text-xs text-[#71717a]">Seed – Series B · {clients.length} active entities</p>
        </Card>

        <Card className="p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#71717a]">
            Drafts Awaiting Review
          </p>
          <p className="mt-2 font-num text-3xl font-semibold text-[#111113] dark:text-[#fafafa]">
            <KineticInt value={totalPendingDrafts} />
          </p>
          <p className="mt-1.5 text-xs text-[#71717a]">Requires qualified CA/CS sign-off</p>
        </Card>

        <Card className="p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#71717a]">
            Active Data-Room Links
          </p>
          <p className="mt-2 font-num text-3xl font-semibold text-[#111113] dark:text-[#fafafa]">
            <KineticInt value={totalActiveLinks} />
          </p>
          <p className="mt-1.5 text-xs text-[#71717a]">Watermarked &amp; revocable</p>
        </Card>
      </div>

      {/* Search & Stage Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="relative max-w-sm w-full">
          <Search className="h-4 w-4 text-[#a1a1aa] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                  ? "bg-[#111113] text-white dark:bg-white dark:text-[#09090b]"
                  : "bg-white dark:bg-[#121215] border border-black/[0.07] dark:border-white/[0.08] text-[#52525b] dark:text-[#a1a1aa] hover:bg-[#f4f4f5] dark:hover:bg-white/[0.05]"
              }`}
            >
              {st === "all" ? "All Stages" : st}
            </button>
          ))}
        </div>
      </div>

      {/* Portfolio Cards with Crisp Equity Split Bar */}
      {filtered.length === 0 ? (
        <Card className="p-12 text-center space-y-2">
          <p className="text-sm font-medium">No client entities match your filter.</p>
          <p className="text-xs text-[#71717a]">Try clearing the search query or selecting All Stages.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filtered.map((c) => {
            const cleanCin = c.startup.cin.replace(/\s*\(SYNTHETIC\)/i, "");
            return (
              <Card
                key={c.startup.id}
                className="p-6 flex flex-col justify-between gap-5 hover:border-black/[0.14] dark:hover:border-white/[0.16] transition-colors"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/startups/${c.startup.slug}`}
                          className="text-[17px] font-semibold tracking-[-0.02em] leading-snug text-[#111113] dark:text-[#fafafa] hover:text-[#059669] dark:hover:text-[#10b981] transition"
                        >
                          {c.startup.name}
                        </Link>
                        <Badge tone="neutral">{c.startup.stage}</Badge>
                      </div>
                      <p className="text-[11px] font-num text-[#71717a] mt-1">
                        {cleanCin} · {c.startup.city}, {c.startup.state}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-num text-lg font-semibold text-[#111113] dark:text-[#fafafa]">
                        {fmtInrCompact(c.startup.latestValuationInr)}
                      </p>
                      <p className="text-[11px] text-[#71717a]">{c.startup.sector}</p>
                    </div>
                  </div>

                  <p className="text-xs text-[#52525b] dark:text-[#a1a1aa] leading-relaxed">{c.startup.summary}</p>

                  {/* Mini Stacked SVG Ownership Bar */}
                  <div className="rounded-xl bg-[#f5f5f7]/80 dark:bg-[#18181b] border border-black/[0.05] dark:border-white/[0.06] p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-[#52525b] dark:text-[#a1a1aa]">Fully Diluted Split</span>
                      <span className="font-num text-[#71717a]">{fmtNum(c.totalFd)} shares</span>
                    </div>
                    <OwnershipSvgBar
                      height={7}
                      showLegend={false}
                      ariaLabel={`${c.startup.name} ownership split`}
                      segments={[
                        { label: "Founders", pct: c.founderPct, color: "#059669" },
                        { label: "Investors", pct: c.investorPct, color: "#27272a" },
                        { label: "ESOP Pool", pct: c.esopPct, color: "#d97706" },
                      ]}
                    />
                    <div className="flex items-center justify-between text-[11px] font-num text-[#52525b] dark:text-[#a1a1aa] pt-0.5">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-[#059669]" />
                        Founders {fmtPct(c.founderPct, 1)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-[#27272a] dark:bg-zinc-400" />
                        Investors {fmtPct(c.investorPct, 1)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-[#d97706]" />
                        ESOP {fmtPct(c.esopPct, 1)}
                      </span>
                    </div>
                  </div>

                  {/* Next Governance Workflow Item */}
                  <div className="flex items-center justify-between gap-3 text-xs text-[#52525b] dark:text-[#a1a1aa]">
                    <span className="truncate">
                      <span className="font-semibold text-[#111113] dark:text-[#fafafa]">Next:</span> {c.startup.nextAction}
                    </span>
                    {c.unconvertedNotesCount > 0 && (
                      <Badge tone="neutral" className="shrink-0 font-num">
                        {fmtInrCompact(c.unconvertedNotesInr)} notes
                      </Badge>
                    )}
                  </div>
                </div>

                {/* Card Footer Actions */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-black/[0.06] dark:border-white/[0.07]">
                  <div className="flex items-center gap-4 text-[11px] text-[#71717a]">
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
                      className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] dark:border-white/[0.1] px-3 py-1.5 text-xs font-medium text-[#3f3f46] dark:text-[#d4d4d8] hover:bg-[#f4f4f5] dark:hover:bg-white/[0.06] transition"
                    >
                      <UserRound className="h-3.5 w-3.5" />
                      Founder
                    </Link>
                    <Link
                      href={`/startups/${c.startup.slug}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#111113] text-white hover:bg-[#27272a] dark:bg-white dark:text-[#09090b] dark:hover:bg-zinc-200 px-3.5 py-1.5 text-xs font-medium transition"
                    >
                      Open Ledger
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
