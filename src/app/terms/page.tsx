import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/LegalDocument";

export const metadata: Metadata = {
  title: "Terms of Service — SutraLedger | ML Dynamic Solutions Private Limited",
  description: "Terms of Service for SutraLedger, operated by ML Dynamic Solutions Private Limited.",
};

export default function Page() {
  return <LegalDocument kind="terms" productName="SutraLedger" />;
}
