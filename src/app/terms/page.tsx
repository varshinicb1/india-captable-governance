import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/LegalDocument";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Terms of service",
  alternates: { canonical: "/terms" },
  description: `Terms of service for ${SITE.name}, operated by M L Dynamic Solutions Private Limited, Hyderabad.`,
};

export default function Page() {
  return <LegalDocument kind="terms" productName={SITE.name} />;
}
