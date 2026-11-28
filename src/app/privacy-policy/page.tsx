import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/LegalDocument";

export const metadata: Metadata = {
  title: "Privacy Policy — SutraLedger | ML Dynamic Solutions Private Limited",
  description: "Privacy Policy for SutraLedger, operated by ML Dynamic Solutions Private Limited.",
};

export default function Page() {
  return <LegalDocument kind="privacy-policy" productName="SutraLedger" />;
}
