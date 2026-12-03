import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/LegalDocument";

export const metadata: Metadata = {
  title: "Contact and support",
  alternates: { canonical: "/contact" },
  description: "Contact & Support for SutraLedger, operated by ML Dynamic Solutions Private Limited.",
};

export default function Page() {
  return <LegalDocument kind="contact" productName="SutraLedger" />;
}
