import type { Metadata } from "next";
import { PricingView } from "@/components/billing/PricingView";
import { SUTRA_PLANS } from "@/lib/billing/plans";

export const metadata: Metadata = {
  title: "Pricing — SutraLedger | ML Dynamic Solutions Private Limited",
  description:
    "INR & USD subscription plans for Indian startups and CA/CS practices. Razorpay UPI/GST and Stripe billing by ML Dynamic Solutions Private Limited.",
};

export default function PricingPage() {
  return (
    <PricingView
      productName="SutraLedger"
      headline="Institutional multi-entity governance, priced transparently."
      subheadline="Start free for early-stage founders. Scale across India Private Limited and US Delaware C-Corp entities with 18% GST Input Tax Credit & USD invoices."
      defaultCurrency="INR"
      accentHex="#09090b"
      plans={SUTRA_PLANS}
    />
  );
}
