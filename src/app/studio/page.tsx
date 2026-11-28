import { Suspense } from "react";
import type { Metadata } from "next";
import { getLetterhead, listHrEmployees, listOpsDocuments } from "@/lib/ops/store";
import { DocumentStudio } from "@/components/ops/document-studio";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "HR, CS & Legal Automation Studio — SutraLedger OS",
  description:
    "Generate Offer Letters, Indian Salary Slips, Companies Act Board Resolutions, NDAs, MoUs, and IP Agreements on your official company letterhead.",
};

export default async function StudioPage() {
  const [letterhead, documents, employees] = await Promise.all([
    getLetterhead(),
    listOpsDocuments(),
    listHrEmployees(),
  ]);

  return (
    <Suspense fallback={<div className="p-8 text-xs text-[#6f7a74]">Loading Document Studio…</div>}>
      <DocumentStudio
        letterhead={letterhead}
        initialDocuments={documents}
        employees={employees}
      />
    </Suspense>
  );
}
