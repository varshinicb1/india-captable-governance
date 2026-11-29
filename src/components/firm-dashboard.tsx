"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  FileSignature,
  FileText,
  FolderLock,
  Search,
  Stamp,
  TrendingUp,
  UserRound,
  Users,
} from "lucide-react";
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

export interface CompanyOsOverview {
  companyName: string;
  letterheadStyle: string;
  employeeCount: number;
  monthlyGrossPayroll: number;
  vaultDocCount: number;
  signedDocCount: number;
  netProfitInr: number;
  pendingCommissionsInr: number;
}

interface Props {
  firm: { name: string; city: string; registrationNote: string } | null;
  clients: FirmClientSummary[];
  companyOs?: CompanyOsOverview;
}

export function FirmDashboard({ firm, clients, companyOs }: Props) {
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
      {/* Institutional Practice Header */}
      <div className="flex flex-col gap-5 border-b border-[#e4e4e7] dark:border-white/[0.08] pb-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#71717a]">
              Practice Overview · {firm?.city ?? "Bengaluru · San Francisco"}
            </p>
            <h1 className="text-2xl sm:text-[28px] font-semibold tracking-[-0.025em] text-[#09090b] dark:text-[#fafafa]">
              {firm?.name?.replace(" (Synthetic Demo)", "") ?? "ML Dynamic Solutions"}
            </h1>
          </div>
          <div className="sm:text-right shrink-0">
            <p className="text-[11px] font-medium text-[#71717a]">Aggregate Valuation</p>
            <p className="font-num text-2xl sm:text-[30px] font-semibold tracking-tight text-[#09090b] dark:text-[#fafafa]">
              <KineticInrCompact value={totalValuation} />
            </p>
          </div>
        </div>

        {/* Portfolio Valuation Allocation Bar */}
        <div className="space-y-2">
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#f4f4f5] dark:bg-white/[0.06] gap-[2px]">
            {clients.map((c, idx) => {
              const pct = totalValuation > 0 ? (c.startup.latestValuationInr / totalValuation) * 100 : 0;
              const palette = ["#18181b", "#047857", "#3f3f46", "#0369a1", "#71717a"];
              const color = palette[idx % palette.length];
              return (
                <Link
                  key={c.startup.id}
                  href={`/startups/${c.startup.slug}`}
                  title={`${c.startup.name}: ${fmtInrCompact(c.startup.latestValuationInr)} (${pct.toFixed(1)}%)`}
                  style={{ width: `${Math.max(pct, 2)}%`, backgroundColor: color }}
                  className="h-full transition-opacity hover:opacity-80"
                />
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11.5px] text-[#52525b] dark:text-[#a1a1aa]">
            {clients.map((c, idx) => {
              const pct = totalValuation > 0 ? (c.startup.latestValuationInr / totalValuation) * 100 : 0;
              const palette = ["#18181b", "#047857", "#3f3f46", "#0369a1", "#71717a"];
              const color = palette[idx % palette.length];
              const shortName = c.startup.name.replace(/\s+Pvt\s+Ltd$/i, "").replace(/\s+(Solutions|Technologies|Analytics|Systems)$/i, "");
              return (
                <Link
                  key={c.startup.id}
                  href={`/startups/${c.startup.slug}`}
                  className="inline-flex items-center gap-1.5 hover:text-[#09090b] dark:hover:text-white transition-colors"
                >
                  <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                  <span className="font-medium">{shortName}</span>
                  <span className="font-num text-[#71717a]">{fmtInrCompact(c.startup.latestValuationInr)}</span>
                  <span className="font-num text-[10.5px] text-[#a1a1aa]">({pct.toFixed(0)}%)</span>
                </Link>
              );
            })}
          </div>
        </div>

        {/* Inline Practice Metrics */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 border-t border-[#f4f4f5] dark:border-white/[0.06] text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[#71717a]">Managed Entities</span>
            <span className="font-num font-semibold text-[#09090b] dark:text-[#fafafa]">
              <KineticInt value={clients.length} />
            </span>
          </div>
          <span className="text-[#e4e4e7] dark:text-[#3f3f46]">/</span>
          <div className="flex items-center gap-2">
            <span className="text-[#71717a]">Pending Drafts</span>
            <span className="font-num font-semibold text-[#09090b] dark:text-[#fafafa]">
              <KineticInt value={totalPendingDrafts} />
            </span>
          </div>
          <span className="text-[#e4e4e7] dark:text-[#3f3f46]">/</span>
          <div className="flex items-center gap-2">
            <span className="text-[#71717a]">Data-Room Links</span>
            <span className="font-num font-semibold text-[#09090b] dark:text-[#fafafa]">
              <KineticInt value={totalActiveLinks} />
            </span>
          </div>
        </div>
      </div>

      {/* Unified Company OS Strip */}
      {companyOs && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#71717a]">
              Company Operations
            </h2>
            <Link href="/audit" className="text-[11.5px] font-medium text-[#52525b] hover:text-[#09090b] transition">
              Audit Ledger →
            </Link>
          </div>
          <div className="kpi-strip grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#e4e4e7] dark:divide-white/[0.08]">
            <Link
              href="/letterhead"
              className="p-4 hover:bg-[#fafafa] dark:hover:bg-white/[0.02] transition group flex flex-col justify-between gap-1.5"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#71717a]">
                  <Stamp className="h-3.5 w-3.5" />
                  Letterhead
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-[#a1a1aa] group-hover:text-[#09090b] transition" />
              </div>
              <p className="text-sm font-semibold text-[#09090b] dark:text-[#fafafa] truncate">
                {companyOs.companyName}
              </p>
              <p className="text-[11px] text-[#71717a] capitalize">
                {companyOs.letterheadStyle} · Watermarked
              </p>
            </Link>

            <Link
              href="/studio"
              className="p-4 hover:bg-[#fafafa] dark:hover:bg-white/[0.02] transition group flex flex-col justify-between gap-1.5"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#71717a]">
                  <FileSignature className="h-3.5 w-3.5" />
                  Document Vault
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-[#a1a1aa] group-hover:text-[#09090b] transition" />
              </div>
              <p className="text-sm font-semibold font-num text-[#09090b] dark:text-[#fafafa]">
                {companyOs.vaultDocCount} Archived · {companyOs.signedDocCount} Signed
              </p>
              <p className="text-[11px] text-[#71717a]">22 IN &amp; US templates</p>
            </Link>

            <Link
              href="/hr"
              className="p-4 hover:bg-[#fafafa] dark:hover:bg-white/[0.02] transition group flex flex-col justify-between gap-1.5"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#71717a]">
                  <Users className="h-3.5 w-3.5" />
                  Payroll &amp; People
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-[#a1a1aa] group-hover:text-[#09090b] transition" />
              </div>
              <p className="text-sm font-semibold font-num text-[#09090b] dark:text-[#fafafa]">
                ₹{companyOs.monthlyGrossPayroll.toLocaleString("en-IN")}/mo
              </p>
              <p className="text-[11px] text-[#71717a]">{companyOs.employeeCount} active employees</p>
            </Link>

            <Link
              href="/finance"
              className="p-4 hover:bg-[#fafafa] dark:hover:bg-white/[0.02] transition group flex flex-col justify-between gap-1.5"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#71717a]">
                  <TrendingUp className="h-3.5 w-3.5" />
                  Net Profit
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-[#a1a1aa] group-hover:text-[#09090b] transition" />
              </div>
              <p className="text-sm font-semibold font-num text-[#047857] dark:text-[#10b981]">
                ₹{companyOs.netProfitInr.toLocaleString("en-IN")}
              </p>
              <p className="text-[11px] text-[#71717a] font-num">
                ₹{companyOs.pendingCommissionsInr.toLocaleString("en-IN")} pending comm.
              </p>
            </Link>
          </div>
        </section>
      )}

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

                  <p className="text-xs text-[#52525b] dark:text-[#a1a1aa] leading-relaxed">
                    {(() => {
                      const cleaned = c.startup.summary.replace(/^Synthetic\s+/i, "");
                      return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
                    })()}
                  </p>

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
