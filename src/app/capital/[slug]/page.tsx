import type { Metadata } from "next";
import { ACCOUNTING_APP } from "@/lib/site";
import { getBooksAccess } from "@/lib/books/access";
import { redirect } from "next/navigation";
import { requirePageStartupAccess } from "@/lib/access/server";
import { getInstruments, getLedgerData } from "@/lib/queries";
import { listCapitalEntries } from "@/lib/capital/store";
import { buildCapitalOverview } from "@/lib/capital/capital";
import { grantVesting } from "@/lib/capital/vesting";
import { CapitalDesk } from "@/components/capital/capital-desk";
import { JurisdictionProvider } from "@/jurisdictions/react";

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
  const today = new Date().toISOString().slice(0, 10);
  const vesting = grantVesting(
    instruments
      .filter((i) => i.kind === "esop_grant" && i.shares > 0)
      .map((i) => ({ holder: i.holder, series: i.series, granted: i.shares, recordedVested: i.vestedShares, issueDate: i.issueDate })),
    [...entries].sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? "")).flatMap((e) =>
      e.kind === "vesting"
        ? [{ holder: e.data.holder, series: e.data.series, schedule: { startDate: e.entryDate, totalMonths: e.data.totalMonths, cliffMonths: e.data.cliffMonths, frequencyMonths: e.data.frequencyMonths } }]
        : [],
    ),
    today,
  );
  // Only what the date picker needs to replay the ledger in the browser.
  const history = ledger.events.map((e) => ({
    id: e.id, eventType: e.eventType, eventDate: e.eventDate, kind: e.kind, series: e.series, holder: e.holder,
    counterparty: e.counterparty, quantity: e.quantity, pricePerUnit: e.pricePerUnit, amountInr: e.amountInr,
  }));
  const books = await getBooksAccess(ctx.userId, startup.id);
  const holders = [...new Set(instruments.map((i) => i.holder))].sort();
  const series = [...new Set(instruments.map((i) => i.series))].sort();
  return (
    <JurisdictionProvider company={{ jurisdiction: startup.jurisdiction, country: startup.country, currency: startup.currency }}>
    <CapitalDesk
      startup={{ slug: startup.slug, name: startup.name, faceValueInr: startup.faceValueInr, authorisedShares: startup.authorisedShares }}
      overview={overview}
      vesting={vesting}
      history={history}
      holders={holders}
      series={series}
      canWrite={ctx.permissions.has("captable:write")}
      accountingUrl={ACCOUNTING_APP.url}
      accountingName={ACCOUNTING_APP.name}
      books={books?.linked ? "linked" : books?.role === "owner" ? "add" : null}
    />
    </JurisdictionProvider>
  );
}
