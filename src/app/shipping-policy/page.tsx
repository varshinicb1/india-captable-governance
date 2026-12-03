import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/LegalDocument";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Delivery policy",
  alternates: { canonical: "/shipping-policy" },
  description: `${SITE.name} is online software: nothing is shipped, and access starts as soon as you sign up or pay.`,
};

export default function Page() {
  return <LegalDocument kind="shipping-policy" productName={SITE.name} />;
}
