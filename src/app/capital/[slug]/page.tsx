import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requirePageStartupAccess } from "@/lib/access/server";
import { getInstruments, getLedgerData } from "@/lib/queries";
import { listCapitalEntries } from "@/lib/capital/store";
import { buildCapitalOverview } from "@/lib/capital/capital";
import { CapitalDesk } from "@/components/capital/capital-desk";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Capital: rounds, share capital and valuations",
  description: "Money raised, share capital, stamp duty, FMV valuations, ESOP exercises and dividends, with the filings each one triggers.",
};

export default async function CapitalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requirePageStartupAccess(slug, "company:read", `/capital/${slug}`);
  // ESOP holders and investors who only see their own holdings get their personal view instead.
  if (!ctx.permissions.has("captable:read")) redirect(`/founder/${slug}`);
  const startup = ctx.startup!;
  const ledger = await getLedgerData(startup);
  const [instruments, entries] = await Promise.all([getInstruments(startup.id), listCapitalEntries(startup.id)]);
  const overview = buildCapitalOverview({
    startup,
    instruments,
    events: ledger.events,
    entries,
    residency: ledger.stakeholders.map((s) => ({ name: s.name, residentStatus: s.residentStatus })),
    today: new Date().toISOString().slice(0, 10),
  });
  const holders = [...new Set(instruments.map((i) => i.holder))].sort();
  const series = [...new Set(instruments.map((i) => i.series))].sort();
  return (
    <CapitalDesk
      startup={{ slug: startup.slug, name: startup.name, faceValueInr: startup.faceValueInr, authorisedShares: startup.authorisedShares }}
      overview={overview}
      holders={holders}
      series={series}
      canWrite={ctx.permissions.has("captable:write")}
      accountingUrl={process.env.NEXT_PUBLIC_ACCOUNTING_APP_URL ?? ""}
      accountingName={process.env.NEXT_PUBLIC_ACCOUNTING_APP_NAME ?? ""}
    />
  );
}
