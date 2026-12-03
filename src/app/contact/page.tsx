import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/LegalDocument";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Contact, grievances and company information",
  alternates: { canonical: "/contact" },
  description: `Contact ${SITE.name} support, billing and the Grievance Officer of M L Dynamic Solutions Private Limited, Hyderabad.`,
};

export default function Page() {
  return <LegalDocument kind="contact" productName={SITE.name} />;
}
