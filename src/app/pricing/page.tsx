import type { Metadata } from "next";
import { PricingView } from "@/components/billing/PricingView";
import { SUTRA_PLANS } from "@/lib/billing/plans";

export const metadata: Metadata = {
  title: "Pricing in INR and USD",
  description:
    "SutraLedger is free for one company. Practice Pro covers up to 25 client companies for CA and CS firms, billed in INR with a GST invoice (UPI via Razorpay) or in USD by card.",
  alternates: { canonical: "/pricing" },
};

export default function PricingPage() {
  return (
    <PricingView
      productName="SutraLedger"
      headline="Free for one company. Priced per practice after that."
      subheadline="Founders start free. CA and CS firms pay one plan for their whole client list, in INR with a GST invoice you can claim input tax credit on, or in USD by card."
      defaultCurrency="INR"
      accentHex="#1b2733"
      plans={SUTRA_PLANS}
    />
  );
}
