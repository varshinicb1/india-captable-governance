import type { Metadata } from "next";
import { PricingView } from "@/components/billing/PricingView";

export const metadata: Metadata = {
  title: "Pricing · SutraLedger",
  description:
    "Rupee pricing for SutraLedger: free for founders, yearly plans for funded startups, and per-company monthly pricing for CA and CS firms. GST invoices, Razorpay payments.",
};

export default function PricingPage() {
  return <PricingView />;
}
