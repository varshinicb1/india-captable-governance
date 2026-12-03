import type { Metadata } from "next";
import { PricingView } from "@/components/billing/PricingView";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "3 days free with every feature. Then ₹399 a month for one company, ₹999 for groups and ₹2,499 for CA and CS firms with 10 clients. Prices plus 18% GST, with a GST tax invoice for every payment.",
  alternates: { canonical: "/pricing" },
};

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ for?: string }> }) {
  const f = (await searchParams).for;
  return <PricingView initialFamily={f === "group" || f === "practice" ? f : "company"} />;
}
