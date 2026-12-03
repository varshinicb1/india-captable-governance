import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageOpsAccess } from "@/lib/access/server";
import { getLetterhead} from "@/lib/ops/store";
import { LetterheadStudio } from "@/components/ops/letterhead-studio";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Letterhead · SutraLedger",
  description:
    "Design your company letterhead: colours matched to your logo, 14 layouts, CIN and GSTIN checks, signature and seal.",
};

export default async function LetterheadPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string }>;
}) {
  const { company } = await searchParams;
  const access = await requirePageOpsAccess(company, "/letterhead");
  const companyId = access.companyId;
  const [letterhead, companies] = await Promise.all([getLetterhead(companyId), Promise.resolve(access.companies)]);

  return (
    <Suspense fallback={<div className="p-8 text-xs text-fg-muted">Loading letterhead…</div>}>
      <LetterheadStudio key={letterhead.id} initial={letterhead} companies={companies} />
    </Suspense>
  );
}
