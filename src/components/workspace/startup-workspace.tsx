"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import * as RadixTabs from "@radix-ui/react-tabs";
import { ArrowLeft, Calculator, FileText, FolderLock, Layers, PieChart, UserRound } from "lucide-react";
import type { DocumentRow, DraftRow, InstrumentRow, StartupRow } from "@/lib/queries";
import type { Instrument, InstrumentKind } from "@/lib/domain/types";
import { fmtInrCompact } from "@/lib/format";
import { Badge } from "@/components/ui/primitives";
import { CapTableTab } from "./cap-table-tab";
import { RoundModelerTab } from "./round-modeler-tab";
import { WaterfallTab } from "./waterfall-tab";
import { DraftsTab } from "./drafts-tab";
import { DataRoomTab, type ShareLinkWithState } from "./dataroom-tab";

export interface WorkspaceInitialData {
  startup: StartupRow;
  instruments: InstrumentRow[];
  drafts: DraftRow[];
  documents: DocumentRow[];
  shareLinks: ShareLinkWithState[];
  aiProvider: string | null;
}

export function StartupWorkspace({ initial, defaultTab = "captable" }: { initial: WorkspaceInitialData; defaultTab?: string }) {
  const [data, setData] = useState<WorkspaceInitialData>(initial);
  const [activeTab, setActiveTab] = useState<string>(defaultTab);
  const [syncing, setSyncing] = useState(false);

  const refresh = useCallback(async () => {
    setSyncing(true);
    try {
      const res = await fetch(`/api/startups/${initial.startup.slug}`, { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as WorkspaceInitialData;
      setData(json);
    } finally {
      setSyncing(false);
    }
  }, [initial.startup.slug]);

  const domainInstruments: Instrument[] = useMemo(
    () =>
      data.instruments.map((r) => ({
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
    [data.instruments],
  );

  const pendingDrafts = data.drafts.filter((d) => d.status !== "reviewed_by_human").length;
  const activeLinks = data.shareLinks.filter((l) => l.state === "active").length;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Startup Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 no-print">
        <div className="space-y-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All CA/CS Firm Clients
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-950 dark:text-white">
              {data.startup.name}
            </h1>
            <Badge tone="blue">{data.startup.stage}</Badge>
            <Badge tone="neutral">{data.startup.sector}</Badge>
            {syncing && <Badge tone="amber">Syncing…</Badge>}
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-mono">{data.startup.cin}</span>
            <span>·</span>
            <span>
              {data.startup.city}, {data.startup.state} (Inc. {data.startup.incorporationYear})
            </span>
            <span>·</span>
            <span>Latest Valuation: {fmtInrCompact(data.startup.latestValuationInr)}</span>
          </p>
        </div>

        <Link
          href={`/founder/${data.startup.slug}`}
          className="inline-flex items-center justify-center gap-1.5 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition shrink-0"
        >
          <UserRound className="h-3.5 w-3.5" />
          Switch to Founder View
        </Link>
      </div>

      {/* Radix Tabs */}
      <RadixTabs.Root value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <RadixTabs.List
          aria-label="Startup governance modules"
          className="no-print flex items-center gap-1 overflow-x-auto rounded-2xl bg-zinc-200/70 dark:bg-zinc-900 p-1 border border-zinc-200/80 dark:border-zinc-800"
        >
          {[
            { id: "captable", label: "Cap Table & Instruments", icon: PieChart, badge: String(data.instruments.length) },
            { id: "round", label: "Round Modeler", icon: Calculator },
            { id: "waterfall", label: "Exit Waterfall", icon: Layers },
            { id: "drafts", label: "Secretarial Drafts", icon: FileText, badge: pendingDrafts > 0 ? `${pendingDrafts} open` : undefined },
            { id: "dataroom", label: "Data Room", icon: FolderLock, badge: `${activeLinks} active` },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <RadixTabs.Trigger
                key={tab.id}
                value={tab.id}
                className="flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium whitespace-nowrap text-zinc-600 dark:text-zinc-400 transition-all cursor-pointer data-[state=active]:bg-white dark:data-[state=active]:bg-zinc-800 data-[state=active]:text-zinc-950 dark:data-[state=active]:text-white data-[state=active]:shadow-xs focus-visible:outline-2 focus-visible:outline-[#0071e3]"
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {tab.badge && (
                  <span className="rounded-full bg-zinc-100 dark:bg-zinc-900 px-1.5 py-0.5 text-[10px] tabular-nums text-zinc-600 dark:text-zinc-300">
                    {tab.badge}
                  </span>
                )}
              </RadixTabs.Trigger>
            );
          })}
        </RadixTabs.List>

        <RadixTabs.Content value="captable" className="focus:outline-none">
          <CapTableTab startup={data.startup} instruments={data.instruments} onRefresh={refresh} />
        </RadixTabs.Content>

        <RadixTabs.Content value="round" className="focus:outline-none">
          <RoundModelerTab startup={data.startup} instruments={domainInstruments} />
        </RadixTabs.Content>

        <RadixTabs.Content value="waterfall" className="focus:outline-none">
          <WaterfallTab startup={data.startup} instruments={domainInstruments} />
        </RadixTabs.Content>

        <RadixTabs.Content value="drafts" className="focus:outline-none">
          <DraftsTab startup={data.startup} drafts={data.drafts} aiProvider={data.aiProvider} onRefresh={refresh} />
        </RadixTabs.Content>

        <RadixTabs.Content value="dataroom" className="focus:outline-none">
          <DataRoomTab startup={data.startup} documents={data.documents} shareLinks={data.shareLinks} onRefresh={refresh} />
        </RadixTabs.Content>
      </RadixTabs.Root>
    </div>
  );
}
