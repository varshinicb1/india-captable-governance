import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageOpsAccess } from "@/lib/access/server";
import { areaFilter } from "@/lib/access/ops-scope";
import { getLetterhead, listHrEmployees, listOpsDocuments } from "@/lib/ops/store";
import { DocumentStudio } from "@/components/ops/document-studio";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "HR, CS & Legal Document Studio (India & US) — SutraLedger OS",
  description:
    "22+ India & US compliance templates (Offer Letters, Paystubs, PAS-3, DGCL §141(f), IRS 83(b), POSH Act, Intercompany IP, NDAs, MoUs) on watermarked official corporate letterhead.",
};

export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string }>;
}) {
  const { company } = await searchParams;
  const access = await requirePageOpsAccess(company, "/studio");
  const companyId = access.companyId;
  const [letterhead, companies, documents, employees] = await Promise.all([
    getLetterhead(companyId),
    Promise.resolve(access.companies),
    listOpsDocuments(companyId).then((r) => areaFilter(access.ctx.permissions).documents(r)),
    listHrEmployees(companyId).then((r) => areaFilter(access.ctx.permissions).only("hr", r)),
  ]);

  return (
    <Suspense fallback={<div className="p-8 text-xs text-fg-muted">Loading Document Studio…</div>}>
      <DocumentStudio
        key={letterhead.id}
        letterhead={letterhead}
        companies={companies}
        initialDocuments={documents}
        employees={employees}
      />
    </Suspense>
  );
}
