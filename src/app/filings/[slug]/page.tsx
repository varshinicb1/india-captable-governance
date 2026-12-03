import type { Metadata } from "next";
import { requirePageStartupAccess } from "@/lib/access/server";
import { getInstruments, getLedgerData } from "@/lib/queries";
import { getCompanyFilings } from "@/lib/filings/queue";
import { listCapitalEntries } from "@/lib/capital/store";
import { listDisclosures, listG2Records, listOverrides } from "@/lib/registers/g2-store";
import { SecretarialDeskLazy as SecretarialDesk } from "@/components/filings/lazy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Secretarial desk — Stakethread",
  description: "Directors, DIR-3 KYC, DSC expiry, late fees, annual filings, FEMA and beneficial-owner checks for one company.",
};

export default async function SecretarialPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requirePageStartupAccess(slug, "filings:read", `/filings/${slug}`);
  const startup = ctx.startup!;
  const ledger = await getLedgerData(startup);
  const [instruments, filings, entries, records, overrides, disclosures] = await Promise.all([
    getInstruments(startup.id),
    getCompanyFilings(startup),
    ctx.permissions.has("captable:read") ? listCapitalEntries(startup.id) : Promise.resolve([]),
    listG2Records(startup.id),
    listOverrides(startup.firmId ?? null),
    listDisclosures(startup.id),
  ]);
  const valuations = entries.flatMap((e) => (e.kind === "valuation" ? [{ date: e.entryDate, fmvPerShareInr: e.data.fmvPerShareInr, purpose: e.data.purpose }] : []));
  return (
    <SecretarialDesk
      company={{ slug: startup.slug, name: startup.name, cin: startup.cin, faceValueInr: startup.faceValueInr, authorisedShares: startup.authorisedShares }}
      instruments={instruments}
      events={ledger.events}
      stakeholders={ledger.stakeholders}
      packs={filings.packs}
      valuations={valuations}
      initialRecords={records}
      extensions={overrides.map((o) => ({ key: o.calendarKey, dueDate: o.dueDate, scope: o.scope }))}
      disclosures={disclosures}
      canWrite={ctx.permissions.has("filings:write")}
      canWriteCapTable={ctx.permissions.has("captable:write")}
    />
  );
}
