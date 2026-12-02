import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageOpsAccess } from "@/lib/access/server";
import { getLetterhead} from "@/lib/ops/store";
import { LetterheadStudio } from "@/components/ops/letterhead-studio";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Letterhead & Watermark Studio — SutraLedger OS",
  description:
    "Generate and save official India & US corporate letterheads with logo watermarks, CIN/GSTIN or Delaware File #/EIN, and authorized signatory blocks.",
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
    <Suspense fallback={<div className="p-8 text-xs text-[#71717a]">Loading Letterhead Studio…</div>}>
      <LetterheadStudio key={letterhead.id} initial={letterhead} companies={companies} />
    </Suspense>
  );
}
