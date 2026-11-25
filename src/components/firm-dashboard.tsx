"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Building2, FileText, FolderLock, Search, UserRound } from "lucide-react";
import type { StartupRow } from "@/lib/queries";
import { fmtInrCompact, fmtNum, fmtPct } from "@/lib/format";
import { Badge, Card, Input, NoticeBanner } from "@/components/ui/primitives";

export interface FirmClientSummary {
  startup: StartupRow;
  totalFd: number;
  founderPct: number;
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
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Hero Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#0071e3] dark:text-[#2997ff]">
            <Building2 className="h-3.5 w-3.5" />
            <span>Multi-Client CA / CS Practice Workspace</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            {firm?.name ?? "Demo CA/CS Practice"}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl">
            {firm?.city} · Manage cap tables, CCPS/CCD/iSAFE conversions, exit waterfalls, Companies Act secretarial drafts, and watermarked diligence rooms across Indian startup clients.
          </p>
        </div>
        <div className="text-xs text-zinc-500 dark:text-zinc-400 lg:text-right">
          <Badge tone="amber">Synthetic Demo Data Only</Badge>
        </div>
      </div>

      <NoticeBanner tone="amber" title="Synthetic Demonstration Environment — Not Legal or Regulatory Compliance Software">
        All 5 Indian startups, CIN placeholders, cap-table entries, valuations, and stakeholders are fictional demo records. Secretarial notices, resolutions, minutes, and MCA checklists (PAS-3, MGT-14, SH-7, SH-4) are unexecuted drafts requiring mandatory review by a qualified CS, CA, or lawyer.
      </NoticeBanner>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Managed Client Entities</p>
          <p className="mt-1.5 text-3xl font-semibold tracking-tight tabular-nums">{clients.length}</p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">Karnataka, Tamil Nadu, Maharashtra, Telangana</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Aggregate Synthetic Valuation</p>
          <p className="mt-1.5 text-3xl font-semibold tracking-tight tabular-nums">{fmtInrCompact(totalValuation)}</p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">Seed through Series B portfolio</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Drafts Awaiting Human Sign-Off</p>
          <p className="mt-1.5 text-3xl font-semibold tracking-tight tabular-nums">{totalPendingDrafts}</p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">Board notices, resolutions &amp; checklists</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Active Data-Room Links</p>
          <p className="mt-1.5 text-3xl font-semibold tracking-tight tabular-nums">{totalActiveLinks}</p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">Role-gated, watermarked &amp; revocable</p>
        </Card>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative max-w-md w-full">
          <Search className="h-4 w-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search clients by name, sector, city, or synthetic CIN…"
            className="pl-10 rounded-full"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {stages.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStageFilter(st)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                stageFilter === st
                  ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-950"
                  : "bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50"
              }`}
            >
              {st === "all" ? "All Stages" : st}
            </button>
          ))}
        </div>
      </div>

      {/* Client Cards Grid */}
      {filtered.length === 0 ? (
        <Card className="p-12 text-center space-y-2">
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">No startup clients match your search.</p>
          <p className="text-xs text-zinc-500">Try clearing the filter or searching another city or sector.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filtered.map((c) => (
            <Card key={c.startup.id} className="p-6 flex flex-col justify-between gap-5 hover:border-zinc-300 dark:hover:border-zinc-700 transition">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/startups/${c.startup.slug}`}
                        className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-white hover:text-[#0071e3] dark:hover:text-[#2997ff] transition"
                      >
                        {c.startup.name}
                      </Link>
                      <Badge tone="blue">{c.startup.stage}</Badge>
                    </div>
                    <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 mt-0.5">{c.startup.cin}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-semibold tabular-nums">{fmtInrCompact(c.startup.latestValuationInr)}</p>
                    <p className="text-[11px] text-zinc-500">
                      {c.startup.city}, {c.startup.state}
                    </p>
                  </div>
                </div>

                <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">{c.startup.summary}</p>

                {/* Metrics Mini-Grid */}
                <div className="grid grid-cols-3 gap-2.5 pt-1">
                  <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/60 dark:border-zinc-800/80 px-3 py-2">
                    <p className="text-[10px] uppercase tracking-wider text-zinc-500">Founders FD</p>
                    <p className="text-sm font-semibold tabular-nums mt-0.5">{fmtPct(c.founderPct, 1)}</p>
                  </div>
                  <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/60 dark:border-zinc-800/80 px-3 py-2">
                    <p className="text-[10px] uppercase tracking-wider text-zinc-500">Total FD Shares</p>
                    <p className="text-sm font-semibold tabular-nums mt-0.5">{fmtNum(c.totalFd)}</p>
                  </div>
                  <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/60 dark:border-zinc-800/80 px-3 py-2">
                    <p className="text-[10px] uppercase tracking-wider text-zinc-500">Open Notes</p>
                    <p className="text-sm font-semibold tabular-nums mt-0.5">
                      {c.unconvertedNotesCount > 0 ? fmtInrCompact(c.unconvertedNotesInr) : "None"}
                    </p>
                  </div>
                </div>

                {/* Next Governance Action */}
                <div className="rounded-xl bg-sky-50/60 dark:bg-sky-950/30 border border-sky-200/60 dark:border-sky-800/50 px-3.5 py-2 text-xs text-sky-900 dark:text-sky-200">
                  <span className="font-semibold">Next workflow item:</span> {c.startup.nextAction}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-zinc-200/70 dark:border-zinc-800/70">
                <div className="flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="inline-flex items-center gap-1">
                    <FileText className="h-3.5 w-3.5" /> {c.pendingReviewDrafts} open draft{c.pendingReviewDrafts === 1 ? "" : "s"}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <FolderLock className="h-3.5 w-3.5" /> {c.activeLinksCount} active link{c.activeLinksCount === 1 ? "" : "s"}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <Link
                    href={`/founder/${c.startup.slug}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <UserRound className="h-3.5 w-3.5" />
                    Founder View
                  </Link>
                  <Link
                    href={`/startups/${c.startup.slug}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3] dark:bg-[#2997ff] text-white dark:text-zinc-950 px-3.5 py-1.5 text-xs font-medium hover:bg-[#0060c2] dark:hover:bg-[#53acff] transition"
                  >
                    Open Workspace
                    <ArrowRight className="h-3.5 w-3.5" />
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
