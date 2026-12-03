import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/LegalDocument";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Cancellation and refund policy",
  alternates: { canonical: "/refund-policy" },
  description: `Cancellation and refund policy for ${SITE.name} subscriptions, including the 3-day free trial and 14-day refund.`,
};

export default function Page() {
  return <LegalDocument kind="refund-policy" productName={SITE.name} />;
}
