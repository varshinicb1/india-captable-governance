import type { Metadata } from "next";
import { getLetterhead } from "@/lib/ops/store";
import { LetterheadStudio } from "@/components/ops/letterhead-studio";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Letterhead Identity Studio — SutraLedger OS",
  description:
    "Generate and save your official corporate letterhead with logo, CIN, GSTIN, and signatory block for automated HR, CS, and Legal documents.",
};

export default async function LetterheadPage() {
  const letterhead = await getLetterhead();
  return <LetterheadStudio initial={letterhead} />;
}
