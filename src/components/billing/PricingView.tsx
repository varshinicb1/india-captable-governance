"use client";

import * as React from "react";
import Link from "next/link";
import { PLANS, TRIAL_DAYS, type PlanCode } from "@/lib/billing/catalog";
import { PlanCards } from "./plan-cards";

const FAQ: Array<{ q: string; a: string }> = [
  {
    q: "Is GST included?",
    a: "Prices are shown before GST. We add 18% GST and issue a GST tax invoice for every payment. Add your GSTIN on the billing page to claim input tax credit.",
  },
  {
    q: "How does the free trial work?",
    a: `Every paid plan has a ${TRIAL_DAYS}-day trial with no card needed. If you subscribe during the trial, the first charge happens only when the trial ends.`,
  },
  {
    q: "How do I pay?",
    a: "Payments run through Razorpay. You can use a card, UPI AutoPay or e-mandate, and renewals are charged automatically.",
  },
  {
    q: "What happens when I change plans?",
    a: "Upgrades start straight away and we refund the unused part of your current plan. Downgrades start when your current paid period ends.",
  },
  {
    q: "Can I cancel any time?",
    a: "Yes. Your plan stays active until the end of the period you've paid for, then your workspace moves to Free. Your data stays where it is.",
  },
  {
    q: "What if a payment fails?",
    a: "Razorpay retries automatically and emails you. You keep full access while it retries. If every retry fails, the workspace moves to Free limits until you update your payment method.",
  },
];

export function PricingView() {
  const [companies, setCompanies] = React.useState(10);

  const href = (code: PlanCode) =>
    code === "free" ? "/auth?next=/dashboard" : `/billing?plan=${code}${code === "firm" ? `&companies=${companies}` : ""}`;

  return (
    <div className="page space-y-12">
      <header className="max-w-2xl space-y-3">
        <p className="text-xs font-medium text-fg-muted">Pricing</p>
        <h1 className="page-title text-fg">Simple rupee pricing, per company</h1>
        <p className="text-sm text-fg-secondary leading-relaxed">
          Start free. Funded startups pay yearly. CA and CS firms pay monthly for each client company they manage, and it gets
          cheaper above 50 companies.
        </p>
      </header>

      <PlanCards
        companies={companies}
        onCompaniesChange={setCompanies}
        renderAction={(code) => (
          <Link href={href(code)} className={code === "firm" ? "btn btn-primary w-full" : "btn btn-secondary w-full"}>
            {code === "free" ? "Start free" : `Try ${PLANS[code].name} free for ${TRIAL_DAYS} days`}
          </Link>
        )}
      />

      <section className="grid gap-x-10 gap-y-6 md:grid-cols-2 max-w-4xl">
        <h2 className="md:col-span-2 text-lg font-semibold tracking-tight text-fg">Questions</h2>
        {FAQ.map((f) => (
          <div key={f.q} className="space-y-1.5">
            <h3 className="text-sm font-medium text-fg">{f.q}</h3>
            <p className="text-[13px] text-fg-secondary leading-relaxed">{f.a}</p>
          </div>
        ))}
      </section>

      <p className="text-xs text-fg-muted">
        Read the <Link href="/terms" className="underline">terms</Link> and the{" "}
        <Link href="/refund-policy" className="underline">cancellation and refund policy</Link>.
      </p>
    </div>
  );
}
