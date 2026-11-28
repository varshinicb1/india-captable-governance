import type { PlanDefinition } from "./core";

export const SUTRA_PLANS: PlanDefinition[] = [
  {
    id: "starter",
    name: "Founder Free",
    tagline: "Essential Indian startup cap-table ledger for early-stage founders.",
    monthlyUsd: 0,
    annualMonthlyUsd: 0,
    monthlyInr: 0,
    annualMonthlyInr: 0,
    ctaLabel: "Switch to Founder Free",
    features: [
      "1 startup entity & up to 25 stakeholders",
      "CCPS, CCD, iSAFE & ESOP vesting tracker",
      "Basic dilution simulator & CSV export",
      "1 watermarked investor diligence room link",
    ],
    entitlements: { entities: 1, diligenceLinks: 1, secretarialDrafts: 3 },
  },
  {
    id: "pro",
    name: "CA/CS Practice Pro",
    tagline: "Built for Indian CA/CS firms and multi-entity startup CFO offices.",
    badge: "Most Popular",
    monthlyUsd: 59,
    annualMonthlyUsd: 47,
    monthlyInr: 4999,
    annualMonthlyInr: 3999,
    ctaLabel: "Upgrade to Practice Pro",
    features: [
      "Up to 25 managed startup entities",
      "Stacked liquidation preference & exit waterfall curves",
      "Unlimited Companies Act drafts (PAS-3, MGT-14, SH-7, SH-4)",
      "Unlimited watermarked & revocable data-room links",
      "18% GST invoice with Input Tax Credit (ITC) by ML Dynamic Solutions",
    ],
    entitlements: { entities: 25, diligenceLinks: 9999, secretarialDrafts: 9999 },
  },
  {
    id: "enterprise",
    name: "Enterprise Firm",
    tagline: "Unlimited client portfolios, white-label diligence rooms, and audit exports.",
    monthlyUsd: 179,
    annualMonthlyUsd: 143,
    monthlyInr: 14999,
    annualMonthlyInr: 11999,
    ctaLabel: "Upgrade to Enterprise Firm",
    features: [
      "Unlimited client entities & partner seats",
      "SHA-256 hash-chained audit ledger & compliance reports",
      "SSO / TOTP MFA enforcement & role-based access",
      "Dedicated onboarding from ML Dynamic Solutions Private Limited",
    ],
    entitlements: { entities: 9999, diligenceLinks: 99999, secretarialDrafts: 99999 },
  },
];

export function getSutraPlan(planId: string): PlanDefinition {
  return SUTRA_PLANS.find((p) => p.id === planId) ?? SUTRA_PLANS[0]!;
}
