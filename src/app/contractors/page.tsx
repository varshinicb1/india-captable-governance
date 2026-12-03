import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageOpsAccess } from "@/lib/access/server";
import { getLetterhead} from "@/lib/ops/store";
import { listContractors } from "@/lib/ops/extended-store";
import { ContractorsHub } from "@/components/ops/contractors-hub";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Contractors, Vendors & IP Compliance — SutraLedger OS",
  description:
    "Manage India 194J/194C & US W-9/1099-NEC contractors, PIIA work-for-hire IP status, and 1-click payouts into Finance.",
};

export default async function ContractorsPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string }>;
}) {
  const { company } = await searchParams;
  const access = await requirePageOpsAccess(company, "/contractors", "finance");
  const companyId = access.companyId;
  const [activeCompany, companies, contractors] = await Promise.all([
    getLetterhead(companyId),
    Promise.resolve(access.companies),
    listContractors(companyId),
  ]);

  return (
    <Suspense fallback={<div className="p-8 text-xs text-fg-muted">Loading Contractors Hub…</div>}>
      <ContractorsHub
        key={activeCompany.id}
        activeCompany={activeCompany}
        companies={companies}
        initialContractors={contractors}
      />
    </Suspense>
  );
}
