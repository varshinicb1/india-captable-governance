import type { Metadata } from "next";
import { PricingView } from "@/components/billing/PricingView";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "SutraLedger is free for one company. Funded startups pay yearly, and CA and CS firms pay ₹500 a month per client company (₹250 above 50), with a GST invoice for every payment.",
  alternates: { canonical: "/pricing" },
};

export default function PricingPage() {
  return <PricingView />;
}
