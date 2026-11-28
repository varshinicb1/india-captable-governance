import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/LegalDocument";

export const metadata: Metadata = {
  title: "Cancellation & Refund Policy — SutraLedger | ML Dynamic Solutions Private Limited",
  description: "Cancellation & Refund Policy for SutraLedger, operated by ML Dynamic Solutions Private Limited.",
};

export default function Page() {
  return <LegalDocument kind="refund-policy" productName="SutraLedger" />;
}
