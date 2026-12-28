"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { UserRound } from "lucide-react";
import dynamic from "next/dynamic";
import type { DocumentRow, DraftRow, InstrumentRow, StartupRow } from "@/lib/queries";
import type { Instrument, InstrumentKind } from "@/lib/domain/types";
import { JurisdictionProvider, jurisdictionView } from "@/jurisdictions/react";
import { CountrySetting } from "./country-setting";
import { GroupTabs } from "@/components/ui/group-tabs";
import { Badge } from "@/components/ui/primitives";
import { CAP_TABLE_TABS, groupsWithout } from "@/lib/tab-groups";
import { CapTableTab } from "./cap-table-tab";
import { RoundModelerTab } from "./round-modeler-tab";
import { WaterfallTab } from "./waterfall-tab";
import { DraftsTab } from "./drafts-tab";
import { DataRoomTab, type ShareLinkWithState } from "./dataroom-tab";
import { RegistersTab, type StakeholderRecord } from "./registers-tab";
import type { LedgerEvent } from "@/lib/registers/registers";
import type { FilingPack } from "@/lib/filings/packs";
import { FilingsTab } from "./filings-tab";

const PrivacyTab = dynamic(() => import("@/components/security/privacy-tab").then((m) => m.PrivacyTab), { ssr: false });
// Equity tools (G1) load on demand, in the browser only, so they stay out of the Worker bundle.
const EquityTools = dynamic(() => import("@/components/capital/equity-tools"), {
  ssr: false,
  loading: () => <p className="text-sm text-fg-muted">Loading equity tools…</p>,
});
// Reports build files in the browser only; loading the tab lazily keeps it out of the server bundle.
const ReportsTab = dynamic(() => import("./reports-tab").then((m) => m.ReportsTab), { ssr: false });
// Agreements (e-sign for shareholders, directors and firms) load on demand, like Reports.
const AgreementsTab = dynamic(() => import("./agreements-tab").then((m) => m.AgreementsTab), { ssr: false });

export interface WorkspaceInitialData {
  startup: StartupRow;
  instruments: InstrumentRow[];
  drafts: DraftRow[];
  documents: DocumentRow[];
  shareLinks: ShareLinkWithState[];
  aiProvider: string | null;
  events: LedgerEvent[];
  stakeholders: StakeholderRecord[];
  filings: FilingPack[];
}

export function StartupWorkspace({
  initial,
  defaultTab = "captable",
  canEditCountry = false,
  noAccess = [],
}: {
  initial: WorkspaceInitialData;
  defaultTab?: string;
  canEditCountry?: boolean;
  /** Screens this person's role may not open. */
  noAccess?: string[];
}) {
  const [data, setData] = useState<WorkspaceInitialData>(initial);
  const place = useMemo(
    () => jurisdictionView(data.startup),
    [data.startup.jurisdiction, data.startup.country, data.startup.currency], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // Tabs a company's country doesn't have (statutory filings outside India, until its pack exists) fall back to the cap table.
  const hiddenTabs = useMemo(() => new Set([...noAccess, ...(place.features.filings ? [] : ["filings"])]), [noAccess, place.features.filings]);
  const [activeTab, setActiveTabRaw] = useState<string>(hiddenTabs.has(defaultTab) ? "captable" : defaultTab);
  const setActiveTab = useCallback((t: string) => setActiveTabRaw(hiddenTabs.has(t) ? "captable" : t), [hiddenTabs]);
  // Follow ?tab= when it changes on the same page (the guided tour links straight to a tab).
  const [tabFromUrl, setTabFromUrl] = useState(defaultTab);
  if (tabFromUrl !== defaultTab) {
    setTabFromUrl(defaultTab);
    setActiveTab(defaultTab);
  }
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

  const openFilings = data.filings.filter((p) => p.status !== "filed").length;
  const pendingDrafts = data.drafts.filter((d) => d.status !== "reviewed_by_human").length;
  const activeLinks = data.shareLinks.filter((l) => l.state === "active").length;
  // A company added a minute ago has no city or state yet: show what is known, never "—, —".
  const cityState = [data.startup.city, data.startup.state]
    .map((x) => x?.trim() ?? "")
    .filter((x) => x && x !== "—" && x !== "-")
    .join(", ");
  const incYear = data.startup.incorporationYear ? `(Inc. ${data.startup.incorporationYear})` : "";
  const companyPlace = [cityState, incYear].filter(Boolean).join(" ");

  return (
    <JurisdictionProvider company={data.startup}>
    <div className="page space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 no-print">
        <div className="space-y-2" data-tour="company-header">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="blue">{data.startup.stage}</Badge>
            <Badge tone="neutral">{data.startup.sector}</Badge>
            {syncing && <Badge tone="amber">Syncing…</Badge>}
          </div>
          <h1 className="page-title text-fg">
            {data.startup.name}
          </h1>
          <p className="text-xs text-fg-muted flex flex-wrap items-center gap-x-3 gap-y-1">
            {data.startup.cin && (
              <>
                <span className="font-num">{data.startup.cin}</span>
                <span>·</span>
              </>
            )}
            {companyPlace && (
              <>
                <span>{companyPlace}</span>
                <span>·</span>
              </>
            )}
            <span className="font-num font-medium text-fg">
              Valuation {place.fmt.compact(data.startup.latestValuationInr)}
            </span>
            {place.country !== "IN" && (
              <>
                <span>·</span>
                <span>
                  {place.name} · {place.fmt.currency}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canEditCountry && <CountrySetting slug={data.startup.slug} country={data.startup.country} onChanged={refresh} />}
          <Link
            href={`/founder/${data.startup.slug}`}
            className="btn btn-secondary btn-sm justify-center shrink-0"
          >
            <UserRound className="h-3.5 w-3.5" />
            Open founder view
          </Link>
        </div>
      </div>
      {place.tier === "basic" && (
        <p className="text-sm text-fg-secondary no-print">
          Filing deadlines for {place.name} aren&apos;t in Stakethread yet. Your cap table, equity plan, registers and data room work as
          usual; check local filing requirements with your adviser.
        </p>
      )}

      <div className="space-y-7">
        <GroupTabs
          label="Cap table pages"
          groups={groupsWithout(CAP_TABLE_TABS, hiddenTabs)}
          value={activeTab}
          onChange={setActiveTab}
          notes={{
            filings: openFilings > 0 ? `${openFilings} open` : undefined,
            drafts: pendingDrafts > 0 ? `${pendingDrafts} open` : undefined,
            dataroom: activeLinks > 0 ? `${activeLinks} shared` : undefined,
          }}
        />

        {activeTab === "captable" && (
          <CapTableTab startup={data.startup} instruments={data.instruments} onRefresh={refresh} />
        )}

        {activeTab === "registers" && (
          <RegistersTab
            startup={data.startup}
            instruments={data.instruments}
            events={data.events}
            stakeholders={data.stakeholders}
            onRefresh={refresh}
          />
        )}

        {activeTab === "filings" && (
          <FilingsTab startup={data.startup} packs={data.filings} onRefresh={refresh} />
        )}

        {activeTab === "round" && (
          <RoundModelerTab startup={data.startup} instruments={domainInstruments} />
        )}

        {activeTab === "waterfall" && (
          <WaterfallTab startup={data.startup} instruments={domainInstruments} />
        )}

        {activeTab === "equity" && (
          <EquityTools startup={data.startup} instruments={domainInstruments} onRefresh={refresh} />
        )}

        {activeTab === "drafts" && (
          <DraftsTab startup={data.startup} drafts={data.drafts} aiProvider={data.aiProvider} onRefresh={refresh} />
        )}

        {activeTab === "dataroom" && (
          <DataRoomTab startup={data.startup} documents={data.documents} shareLinks={data.shareLinks} onRefresh={refresh} />
        )}

        {activeTab === "privacy" && (
          <PrivacyTab slug={data.startup.slug} companyName={data.startup.name} />
        )}

        {activeTab === "agreements" && (
          <AgreementsTab slug={data.startup.slug} />
        )}

        {activeTab === "reports" && (
          <ReportsTab
            startup={data.startup}
            instruments={data.instruments}
            domainInstruments={domainInstruments}
            events={data.events}
            stakeholders={data.stakeholders}
            filings={data.filings}
            shareLinks={data.shareLinks}
          />
        )}
      </div>
    </div>
    </JurisdictionProvider>
  );
}
