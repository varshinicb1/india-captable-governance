import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/LegalDocument";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Cookie policy",
  alternates: { canonical: "/cookie-policy" },
  description: `The cookies ${SITE.name} uses: only what is needed to sign you in and keep you secure.`,
};

export default function Page() {
  return <LegalDocument kind="cookie-policy" productName={SITE.name} />;
}
