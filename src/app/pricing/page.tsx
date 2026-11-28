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
      headline="Institutional equity & secretarial governance, priced transparently."
      subheadline="Free for early-stage founders. Built to scale across multi-client Indian CA/CS practices with 18% GST Input Tax Credit invoices."
      defaultCurrency="INR"
      accentHex="#047857"
      plans={SUTRA_PLANS}
    />
  );
}
