import type { Metadata } from "next";
import { getFirmOverview } from "@/lib/queries";
import { requirePageDataScope } from "@/lib/access/server";
import { CapTableImport } from "@/components/import/cap-table-import";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Import a cap table — Stakethread",
  description: "Bring a client's cap table in from Excel, CSV or a Carta, Pulley or Qapita export in minutes.",
};

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams;
  const { scope } = await requirePageDataScope("/import", "captable:write");
  const { clients } = await getFirmOverview({ startupIds: scope.startupIds });
  return (
    <CapTableImport
      initialCompany={company}
      companies={clients.map((c) => ({
        slug: c.startup.slug,
        name: c.startup.name,
        cin: c.startup.cin,
        authorisedShares: c.startup.authorisedShares,
        faceValueInr: c.startup.faceValueInr,
        instrumentCount: c.instrumentCount,
      }))}
    />
  );
}
