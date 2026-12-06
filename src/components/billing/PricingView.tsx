"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Check, Minus, ShieldCheck } from "lucide-react";
import {
  FAMILIES,
  FEATURE_LABELS,
  hasFeature,
  LIMIT_LABELS,
  limitsFor,
  PLANS,
  TRIAL_DAYS,
  type FeatureKey,
  type LimitKey,
  type PaidPlanCode,
} from "@/lib/billing/catalog";
import { ClientCountInput, FamilyTabs, GstSwitch, PlanCards, PricingStyles, type Family } from "./plan-cards";
import { GST_REGISTERED } from "@/lib/legal/company";

const FAQ: Array<{ q: string; a: string }> = [
  {
    q: "Are prices with or without GST?",
    a: GST_REGISTERED
      ? "Prices are per month, before GST. We add 18% GST and send a GST tax invoice for every payment, with CGST and SGST or IGST depending on your state. Add your GSTIN to claim input tax credit. Use the switch above to see prices with GST."
      : "The price you see is the price you pay. M L Dynamic Solutions is not registered under GST yet, so no GST is added and none can be claimed as input tax credit. You get an invoice for every payment. If we register later, we will tell you before any price changes.",
  },
  {
    q: "How does the free trial work?",
    a: `Every new workspace gets ${TRIAL_DAYS} days of every feature, with no card. If you pick a plan during the trial, you aren't charged until it ends. If you don't, the workspace becomes read-only: nothing is deleted, and you can still view and export everything.`,
  },
  {
    q: "How do I pay?",
    a: "Through Razorpay, with UPI AutoPay, any Indian card, or an e-mandate on your bank account. Renewals are charged automatically each month. We never see or store your card details.",
  },
  {
    q: "What happens when I change plans?",
    a: "Upgrades start straight away and we refund the unused days of your current plan to your original payment method, with a GST credit note. Downgrades start when the month you've paid for ends.",
  },
  {
    q: "Can I move from one company to several, or to a firm plan?",
    a: "Yes, any time, from the billing page. Your companies, documents and history stay exactly where they are.",
  },
  {
    q: "What if a payment fails?",
    a: "Razorpay retries automatically and emails you, and you keep full access while it does. If every retry fails, the workspace becomes read-only until you update your payment method. Nothing is ever deleted.",
  },
  {
    q: "Can I cancel any time?",
    a: "Yes, in two clicks on the billing page. You keep your plan until the end of the month you've paid for. No calls, no lock-in.",
  },
  {
    q: "Who counts as a team member?",
    a: "People in your organisation: partners, staff, finance team. Founders, investors, employees and auditors you invite to a single company are free and never count.",
  },
];

const MATRIX_FEATURES: FeatureKey[] = [
  "statutoryRegisters",
  "complianceCalendar",
  "filingPacks",
  "esopAdmin",
  "dataRoom",
  "csvExport",
  "waterfall",
  "femaWorkflows",
  "investorReporting",
  "auditExport",
  "clientPortal",
  "bulkActions",
  "prioritySupport",
];
const MATRIX_LIMITS: LimitKey[] = ["companies", "teamMembers", "stakeholdersPerCompany", "dataRoomLinksPerCompany"];

/** What CA/CS firms use today, and how we compare. Categories, not brands; claims we can stand behind. */
const SWITCH_ROWS: Array<{ need: string; us: string; them: string }> = [
  {
    need: "Statutory registers",
    us: "Written for you from every allotment, transfer and grant",
    them: "Typed by hand in Excel or Word, per client",
  },
  {
    need: "MCA filing packs",
    us: "PAS-3, SH-7, MGT-7, DIR-12 drafts ready when the event happens",
    them: "Rebuilt from scratch each time, often after the deadline",
  },
  {
    need: "One queue for all clients",
    us: "Every client's next deadline and the fine for missing it, in one list",
    them: "Separate calendars and reminders per client, or a wall chart",
  },
  {
    need: "Cap table and ESOPs",
    us: "Included for every client company",
    them: "A separate cap table tool, priced in dollars per company",
  },
  {
    need: "Price for 25 clients",
    us: "₹4,999 a month on Practice Pro, about ₹200 per client",
    them: "Per-user practice software plus per-company cap table tools",
  },
  {
    need: "Client access",
    us: "Your-brand portal for founders to see their own company",
    them: "Email and WhatsApp threads with attachments",
  },
  {
    need: "Proof of work",
    us: "Tamper-evident audit trail per client, exportable for peer review",
    them: "Scattered emails and folder timestamps",
  },
];

export function PricingView({ initialFamily = "company" }: { initialFamily?: Family }) {
  const [family, setFamily] = React.useState<Family>(initialFamily);
  const [clients, setClients] = React.useState(25);
  const [showGst, setShowGst] = React.useState(false);

  const pick = (f: Family) => {
    setFamily(f);
    const url = new URL(window.location.href);
    url.searchParams.set("for", f);
    window.history.replaceState(null, "", url);
  };

  const href = (code: PaidPlanCode, companies: number) => {
    const next = `/billing?plan=${code}${PLANS[code].perCompany ? `&companies=${companies}` : ""}`;
    return `/auth?mode=register&next=${encodeURIComponent(next)}`;
  };
  const famDef = FAMILIES.find((f) => f.family === family)!;

  return (
    <div className="page space-y-16 pb-8">
      <PricingStyles />
      <header className="mx-auto max-w-3xl text-center space-y-5 pt-4">
        <h1 className="text-[34px] sm:text-[48px] leading-[1.05] font-semibold tracking-[-0.035em] text-fg text-balance">
          Simple pricing in rupees.
          <br className="hidden sm:block" /> Pay for what you run.
        </h1>
        <p className="mx-auto max-w-xl text-[15px] sm:text-[16px] leading-relaxed text-fg-secondary text-pretty">
          A flat price per company, not per stakeholder or per grant.
          {" "}{TRIAL_DAYS} days free with every feature and no card, then monthly, cancel any time, with{" "}
          {GST_REGISTERED ? "a GST invoice" : "an invoice"} for every payment.
        </p>
      </header>

      <section aria-label="Plans" className="space-y-6">
        <div className="flex flex-col items-center gap-4">
          <FamilyTabs value={family} onChange={pick} />
          <p className="text-[13px] text-fg-muted text-center">{famDef.blurb}</p>
        </div>
        {family === "practice" && <ClientCountInput value={clients} onChange={setClients} />}
        <h2 className="sr-only">Plans</h2>
        <PlanCards
          family={family}
          clients={clients}
          showGst={showGst}
          renderAction={(code, companies) => (
            <Link
              href={href(code, companies)}
              className={`btn ${code === "growth" || code === "group_growth" || PLANS[code].level === 2 ? "btn-primary" : "btn-secondary"} w-full h-11 justify-center text-center text-[14px]`}
            >
              Start {TRIAL_DAYS}-day free trial
            </Link>
          )}
        />
        <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
          <GstSwitch value={showGst} onChange={setShowGst} />
          <p className="inline-flex items-center gap-2 text-[12.5px] text-fg-muted">
            <ShieldCheck className="h-4 w-4" aria-hidden /> Payments by Razorpay · UPI AutoPay, cards and e-mandate
          </p>
        </div>
      </section>

      <section aria-labelledby="compare" className="space-y-5">
        <div className="flex items-end justify-between gap-4">
          <h2 id="compare" className="text-[22px] font-semibold tracking-tight text-fg">
            Compare plans: {famDef.label}
          </h2>
        </div>
        <div className="surface-card rounded-[22px] overflow-x-auto">
          <table className="pricing-matrix w-full min-w-[560px] text-left text-[13.5px]">
            <thead>
              <tr className="text-[12.5px] text-fg-muted">
                <th className="font-medium w-[40%]">
                  <span className="sr-only">Feature</span>
                </th>
                {famDef.plans.map((c) => (
                  <th key={c} className="font-semibold text-fg text-center">
                    {PLANS[c].short}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MATRIX_LIMITS.map((k) => (
                <tr key={k}>
                  <td className="text-fg-secondary">{k === "companies" && family === "practice" ? "Client companies included" : LIMIT_LABELS[k]}</td>
                  {famDef.plans.map((c) => {
                    const v = limitsFor(c)[k];
                    return (
                      <td key={c} className="text-center font-num tabular-nums text-fg">
                        {v === null ? "Unlimited" : v}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {family === "practice" && (
                <tr>
                  <td className="text-fg-secondary">Each extra client, per month</td>
                  {famDef.plans.map((c) => (
                    <td key={c} className="text-center font-num tabular-nums text-fg">
                      ₹{PLANS[c].extraCompanyPaise / 100}
                    </td>
                  ))}
                </tr>
              )}
              {MATRIX_FEATURES.map((f) => (
                <tr key={f}>
                  <td className="text-fg-secondary">{FEATURE_LABELS[f]}</td>
                  {famDef.plans.map((c) => (
                    <td key={c} className="text-center">
                      {hasFeature(c, f) ? (
                        <Check className="inline h-4 w-4 text-fg" aria-label="Included" />
                      ) : (
                        <Minus className="inline h-4 w-4 text-fg-faint" aria-label="Not included" />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="firms" className="space-y-6">
        <div className="max-w-2xl space-y-2">
          <p className="text-[12.5px] font-medium text-fg-muted">For CA and CS firms</p>
          <h2 id="firms" className="text-[26px] sm:text-[30px] leading-tight font-semibold tracking-[-0.025em] text-fg text-balance">
            Replace the spreadsheet, the reminder list and the separate cap table tool.
          </h2>
          <p className="text-[14.5px] text-fg-secondary leading-relaxed">
            Most firms run client secretarial work on Excel registers, a calendar, and the MCA portal, with a dollar-priced cap
            table tool for funded clients. Here it is one workspace, priced per client in rupees.
          </p>
        </div>
        <div className="surface-card rounded-[22px] overflow-hidden">
          <div className="hidden md:grid grid-cols-[1fr_1.4fr_1.4fr] gap-0 px-5 py-3 text-[12.5px] font-medium text-fg-muted border-b border-line">
            <span>What you need</span>
            <span className="text-fg">With us</span>
            <span>How most firms do it today</span>
          </div>
          <ul>
            {SWITCH_ROWS.map((r, i) => (
              <li key={r.need} className={`grid md:grid-cols-[1fr_1.4fr_1.4fr] gap-1 md:gap-0 px-5 py-4 ${i ? "border-t border-line" : ""}`}>
                <span className="text-[13.5px] font-medium text-fg">{r.need}</span>
                <span className="text-[13.5px] text-fg leading-relaxed flex gap-2 md:pr-6">
                  <Check className="h-4 w-4 mt-0.5 shrink-0" aria-hidden />
                  {r.us}
                </span>
                <span className="text-[13.5px] text-fg-muted leading-relaxed pl-6 md:pl-0">{r.them}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => pick("practice")} className="btn btn-primary h-11 px-5 inline-flex items-center justify-center gap-2">
            See firm plans <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
          <span className="text-[12.5px] text-fg-muted">Bring client cap tables from Excel. Each import takes minutes.</span>
        </div>
      </section>

      <section aria-labelledby="faq" className="grid gap-x-12 gap-y-7 md:grid-cols-2">
        <h2 id="faq" className="md:col-span-2 text-[22px] font-semibold tracking-tight text-fg">
          Questions
        </h2>
        {FAQ.map((f) => (
          <div key={f.q} className="space-y-1.5">
            <h3 className="text-[14.5px] font-medium text-fg">{f.q}</h3>
            <p className="text-[13.5px] text-fg-secondary leading-relaxed">{f.a}</p>
          </div>
        ))}
      </section>

      <p className="text-xs text-fg-muted">
        All prices in Indian rupees per month{GST_REGISTERED ? ", before 18% GST" : ", no GST charged"}. Read the{" "}
        <Link href="/terms" className="underline">
          terms
        </Link>{" "}
        and the{" "}
        <Link href="/refund-policy" className="underline">
          cancellation and refund policy
        </Link>
        .
      </p>
    </div>
  );
}
