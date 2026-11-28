import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/LegalDocument";

export const metadata: Metadata = {
  title: "Contact & Support — SutraLedger | ML Dynamic Solutions Private Limited",
  description: "Contact & Support for SutraLedger, operated by ML Dynamic Solutions Private Limited.",
};

export default function Page() {
  return <LegalDocument kind="contact" productName="SutraLedger" />;
}
