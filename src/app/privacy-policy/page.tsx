import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/LegalDocument";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy policy",
  alternates: { canonical: "/privacy-policy" },
  description: `How ${SITE.name} handles personal data under India's DPDP Act, 2023: what we collect, where it is stored, your rights and our Grievance Officer.`,
};

export default function Page() {
  return <LegalDocument kind="privacy-policy" productName={SITE.name} />;
}
