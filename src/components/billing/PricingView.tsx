"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  Building2,
  Check,
  CreditCard,
  FileText,
  Lock,
  Receipt,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";

export interface PricingPlan {
  id: "starter" | "pro" | "enterprise";
  name: string;
  tagline: string;
  badge?: string;
  monthlyUsd: number;
  annualMonthlyUsd: number;
  monthlyInr: number;
  annualMonthlyInr: number;
  perSeat?: boolean;
  ctaLabel: string;
  features: string[];
}

export interface BillingStatusPayload {
  authenticated: boolean;
  companyName: string;
  stripeLive: boolean;
  razorpayLive: boolean;
  subscription: {
    planId: "starter" | "pro" | "enterprise";
    interval: "month" | "year";
    currency: "INR" | "USD";
    gateway: "stripe" | "razorpay" | "sandbox";
    status: string;
    seats: number;
    customerGstin: string | null;
    currentPeriodEnd: string;
    cancelAtPeriodEnd: boolean;
  };
  usage: Array<{ label: string; used: number; limit: number | string }>;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    planId: string;
    interval: string;
    subtotal: number;
    taxAmount: number;
    total: number;
    currency: "INR" | "USD";
    status: string;
    gateway: string;
    customerGstin: string | null;
    issuedAt: string;
  }>;
}

interface PricingViewProps {
  productName: string;
  headline: string;
  subheadline: string;
  defaultCurrency?: "INR" | "USD";
  accentHex?: string;
  plans: PricingPlan[];
}

function formatMoney(amount: number, currency: "INR" | "USD"): string {
  if (amount === 0) return currency === "INR" ? "₹0" : "$0";
  return currency === "INR"
    ? `₹${amount.toLocaleString("en-IN")}`
    : `$${amount.toLocaleString("en-US")}`;
}

export function PricingView({
  productName,
  headline,
  subheadline,
  defaultCurrency = "INR",
  accentHex = "#0071e3",
  plans,
}: PricingViewProps) {
  const [interval, setInterval] = React.useState<"year" | "month">("year");
  const [currency, setCurrency] = React.useState<"INR" | "USD">(defaultCurrency);
  const [status, setStatus] = React.useState<BillingStatusPayload | null>(null);
  const [selectedPlan, setSelectedPlan] = React.useState<PricingPlan | null>(null);
  const [seats, setSeats] = React.useState(1);
  const [gstin, setGstin] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [banner, setBanner] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const loadStatus = React.useCallback(async () => {
    try {
      const res = await fetch("/api/billing/status", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as BillingStatusPayload;
        setStatus(data);
        if (data.subscription.customerGstin) setGstin(data.subscription.customerGstin);
      }
    } catch {
      /* ignore */
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    fetch("/api/billing/status", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<BillingStatusPayload>) : null))
      .then((data) => {
        if (!active || !data) return;
        setStatus(data);
        if (data.subscription.customerGstin) setGstin(data.subscription.customerGstin);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleCheckout = async (plan: PricingPlan) => {
    setSubmitting(true);
    setBanner(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planId: plan.id,
          interval,
          currency,
          seats: plan.perSeat ? seats : 1,
          customerGstin: gstin.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        checkoutUrl?: string;
        mode?: string;
        invoiceNumber?: string;
      };
      if (!res.ok) {
        setBanner({ tone: "err", text: json.error ?? "Unable to complete checkout." });
        return;
      }
      if (json.checkoutUrl) {
        window.location.assign(json.checkoutUrl);
        return;
      }
      setSelectedPlan(null);
      setBanner({
        tone: "ok",
        text: json.invoiceNumber
          ? `Upgraded to ${plan.name}. Invoice ${json.invoiceNumber} issued by ML Dynamic Solutions Private Limited.`
          : `Switched workspace to ${plan.name}.`,
      });
      await loadStatus();
    } catch {
      setBanner({ tone: "err", text: "Network error while contacting billing API." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelToggle = async (cancel: boolean) => {
    setSubmitting(true);
    try {
      const res = await fetch("/api/billing/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cancelAtPeriodEnd: cancel }),
      });
      if (res.ok) {
        setBanner({
          tone: "ok",
          text: cancel
            ? "Subscription scheduled to cancel at period end. Full access continues until then."
            : "Subscription resumed cleanly.",
        });
        await loadStatus();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const currentPlanId = status?.subscription.planId ?? "starter";

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-10 space-y-12">
      {/* Header */}
      <div className="text-center max-w-2xl mx-auto space-y-4">
        <div className="inline-flex items-center gap-2 rounded-full border border-current/12 px-3 py-1 text-[11px] font-medium opacity-80">
          <Building2 className="h-3.5 w-3.5" style={{ color: accentHex }} />
          <span>ML Dynamic Solutions Private Limited · {productName}</span>
        </div>

        <h1 className="text-3xl sm:text-[42px] font-semibold tracking-[-0.03em] leading-[1.08]">
          {headline}
        </h1>
        <p className="text-sm sm:text-[15px] opacity-70 leading-relaxed">{subheadline}</p>

        {/* Billing Interval & Currency Controls */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <div className="inline-flex items-center rounded-full border border-current/15 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setInterval("year")}
              className={`rounded-full px-4 py-1.5 transition cursor-pointer ${
                interval === "year" ? "bg-current text-white dark:text-black" : "opacity-70 hover:opacity-100"
              }`}
              style={interval === "year" ? { backgroundColor: accentHex, color: "#ffffff" } : undefined}
            >
              Annual <span className="ml-1 text-[10px] font-semibold opacity-90">Save 20%</span>
            </button>
            <button
              type="button"
              onClick={() => setInterval("month")}
              className={`rounded-full px-4 py-1.5 transition cursor-pointer ${
                interval === "month" ? "font-semibold" : "opacity-70 hover:opacity-100"
              }`}
              style={interval === "month" ? { backgroundColor: accentHex, color: "#ffffff" } : undefined}
            >
              Monthly
            </button>
          </div>

          <div className="inline-flex items-center rounded-full border border-current/15 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setCurrency("INR")}
              className={`rounded-full px-3 py-1.5 transition cursor-pointer ${
                currency === "INR" ? "bg-black/10 dark:bg-white/15 font-semibold" : "opacity-65 hover:opacity-100"
              }`}
            >
              INR (₹ · UPI / GST)
            </button>
            <button
              type="button"
              onClick={() => setCurrency("USD")}
              className={`rounded-full px-3 py-1.5 transition cursor-pointer ${
                currency === "USD" ? "bg-black/10 dark:bg-white/15 font-semibold" : "opacity-65 hover:opacity-100"
              }`}
            >
              USD ($ · Card)
            </button>
          </div>
        </div>
      </div>

      {banner && (
        <div
          className={`mx-auto max-w-3xl rounded-2xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 ${
            banner.tone === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 3-Tier Pricing Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        {plans.map((plan) => {
          const isPro = plan.id === "pro";
          const isCurrent = currentPlanId === plan.id;
          const unitPrice =
            currency === "INR"
              ? interval === "year"
                ? plan.annualMonthlyInr
                : plan.monthlyInr
              : interval === "year"
                ? plan.annualMonthlyUsd
                : plan.monthlyUsd;

          return (
            <motion.div
              key={plan.id}
              whileHover={{ y: -3 }}
              transition={{ type: "spring", stiffness: 360, damping: 28 }}
              className={`relative flex flex-col justify-between rounded-3xl border p-7 transition-shadow ${
                isPro
                  ? "border-2 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.22)]"
                  : "border-current/12"
              }`}
              style={isPro ? { borderColor: accentHex } : undefined}
            >
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold tracking-tight">{plan.name}</h2>
                  {plan.badge && (
                    <span
                      className="rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold text-white"
                      style={{ backgroundColor: accentHex }}
                    >
                      {plan.badge}
                    </span>
                  )}
                </div>

                <p className="text-xs opacity-70 leading-relaxed min-h-[2.4rem]">{plan.tagline}</p>

                <div className="pt-1">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-4xl font-semibold tracking-tight tabular-nums">
                      {formatMoney(unitPrice, currency)}
                    </span>
                    <span className="text-xs opacity-65">
                      {unitPrice === 0 ? "forever" : plan.perSeat ? "/ seat / mo" : "/ mo"}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] opacity-60">
                    {unitPrice === 0
                      ? "No credit card required"
                      : interval === "year"
                        ? `Billed annually${currency === "INR" ? " · +18% GST" : ""}`
                        : `Billed monthly${currency === "INR" ? " · +18% GST" : ""}`}
                  </p>
                </div>

                <ul className="space-y-2.5 pt-2 border-t border-current/10 text-xs">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5">
                      <Check className="h-4 w-4 shrink-0 mt-0.5" style={{ color: accentHex }} />
                      <span className="opacity-85 leading-snug">{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-7">
                {isCurrent ? (
                  <div className="w-full rounded-xl border border-current/15 py-2.5 text-center text-xs font-semibold opacity-75">
                    Current Active Plan
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      if (plan.id === "starter") {
                        void handleCheckout(plan);
                      } else {
                        setSelectedPlan(plan);
                      }
                    }}
                    className="w-full rounded-xl py-2.5 px-4 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                    style={
                      isPro
                        ? { backgroundColor: accentHex, color: "#ffffff" }
                        : { border: "1px solid currentColor" }
                    }
                  >
                    {plan.ctaLabel}
                  </button>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Live Usage Meters & Active Subscription Summary */}
      {status && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-3xl border border-current/12 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider opacity-60">
                  Workspace Entitlements
                </p>
                <h3 className="text-base font-semibold capitalize mt-0.5">
                  {status.subscription.planId} Plan · {status.subscription.status}
                </h3>
              </div>
              <Link href="/portal" className="text-xs font-medium hover:underline" style={{ color: accentHex }}>
                Manage in Portal →
              </Link>
            </div>

            <div className="space-y-3 pt-1">
              {status.usage.map((u) => {
                const numericLimit = typeof u.limit === "number" ? u.limit : null;
                const pct = numericLimit ? Math.min(100, Math.round((u.used / numericLimit) * 100)) : 28;
                return (
                  <div key={u.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="opacity-80">{u.label}</span>
                      <span className="font-mono text-[11px] opacity-70 tabular-nums">
                        {u.used} / {u.limit}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-current/10 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: accentHex }} />
                    </div>
                  </div>
                );
              })}
            </div>

            {status.subscription.planId !== "starter" && (
              <div className="pt-3 border-t border-current/10 flex items-center justify-between text-xs">
                <span className="opacity-70">
                  {status.subscription.cancelAtPeriodEnd ? "Ends" : "Renews"}{" "}
                  {new Date(status.subscription.currentPeriodEnd).toLocaleDateString()}
                </span>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleCancelToggle(!status.subscription.cancelAtPeriodEnd)}
                  className="font-medium underline opacity-80 hover:opacity-100 cursor-pointer"
                >
                  {status.subscription.cancelAtPeriodEnd ? "Resume renewal" : "Cancel at period end"}
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 rounded-3xl border border-current/12 p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 opacity-70" />
                <h3 className="text-base font-semibold">Invoices · ML Dynamic Solutions Pvt Ltd</h3>
              </div>
              <span className="text-[11px] font-mono opacity-60">
                {status.stripeLive || status.razorpayLive ? "Live Gateway" : "Sandbox Mode"}
              </span>
            </div>

            {status.invoices.length === 0 ? (
              <p className="text-xs opacity-65 py-6 text-center">
                No paid invoices yet. Upgrade to Pro or Enterprise above to generate an instant GST-ready invoice.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-current/10 text-[10.5px] uppercase tracking-wider opacity-60">
                      <th className="py-2 pr-3">Invoice</th>
                      <th className="py-2 px-3">Plan</th>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3 text-right">Total</th>
                      <th className="py-2 pl-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-current/10">
                    {status.invoices.map((inv) => (
                      <tr key={inv.id}>
                        <td className="py-2.5 pr-3 font-mono font-medium">{inv.invoiceNumber}</td>
                        <td className="py-2.5 px-3 capitalize">
                          {inv.planId} ({inv.interval})
                        </td>
                        <td className="py-2.5 px-3 opacity-70">
                          {new Date(inv.issuedAt).toLocaleDateString()}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                          {formatMoney(inv.total, inv.currency)}
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-600 dark:text-emerald-400">
                            {inv.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Trust & Corporate Footer Strip */}
      <div className="rounded-3xl border border-current/12 p-6 grid grid-cols-1 md:grid-cols-3 gap-6 text-xs">
        <div className="flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 shrink-0" style={{ color: accentHex }} />
          <div>
            <p className="font-semibold">Dual-Gateway Billing</p>
            <p className="opacity-70 mt-0.5 leading-relaxed">
              Supports Razorpay (UPI AutoPay, NetBanking, Indian cards) and Stripe (global cards) with idempotent HMAC webhooks.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <FileText className="h-5 w-5 shrink-0" style={{ color: accentHex }} />
          <div>
            <p className="font-semibold">GST-Compliant B2B Invoicing</p>
            <p className="opacity-70 mt-0.5 leading-relaxed">
              Issued by ML Dynamic Solutions Private Limited with 18% GST calculation and customer GSTIN capture for Input Tax Credit.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <Lock className="h-5 w-5 shrink-0" style={{ color: accentHex }} />
          <div>
            <p className="font-semibold">Zero Lock-In Guarantee</p>
            <p className="opacity-70 mt-0.5 leading-relaxed">
              Cancel or switch tiers anytime with 1 click. Full data export available on every plan, including Starter.
            </p>
          </div>
        </div>
      </div>

      {/* Checkout Modal */}
      {selectedPlan && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedPlan(null);
          }}
        >
          <div className="w-full max-w-md rounded-3xl border border-black/10 dark:border-white/15 bg-white dark:bg-[#141417] text-[#111113] dark:text-[#fafafa] p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4" style={{ color: accentHex }} />
                <h3 className="text-base font-semibold">Upgrade to {selectedPlan.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlan(null)}
                className="rounded-lg p-1 opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selectedPlan.perSeat && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium opacity-80">Team Seats</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={seats}
                  onChange={(e) => setSeats(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full h-10 rounded-xl border border-black/15 dark:border-white/15 bg-transparent px-3 text-sm font-mono"
                />
              </div>
            )}

            {currency === "INR" && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium opacity-80">
                  Customer GSTIN <span className="opacity-55">(optional · for 18% ITC)</span>
                </label>
                <input
                  type="text"
                  maxLength={15}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="29ABCDE1234F1Z5"
                  className="w-full h-10 rounded-xl border border-black/15 dark:border-white/15 bg-transparent px-3 text-sm font-mono uppercase"
                />
              </div>
            )}

            {(() => {
              const unit =
                currency === "INR"
                  ? interval === "year"
                    ? selectedPlan.annualMonthlyInr
                    : selectedPlan.monthlyInr
                  : interval === "year"
                    ? selectedPlan.annualMonthlyUsd
                    : selectedPlan.monthlyUsd;
              const months = interval === "year" ? 12 : 1;
              const sub = unit * months * (selectedPlan.perSeat ? seats : 1);
              const tax = currency === "INR" ? Math.round(sub * 0.18) : 0;
              const total = sub + tax;
              return (
                <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.04] p-4 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="opacity-70">
                      {selectedPlan.name} ({interval === "year" ? "Annual" : "Monthly"})
                    </span>
                    <span className="font-mono">{formatMoney(sub, currency)}</span>
                  </div>
                  {currency === "INR" && (
                    <div className="flex justify-between">
                      <span className="opacity-70">GST (18%)</span>
                      <span className="font-mono">{formatMoney(tax, currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 border-t border-black/10 dark:border-white/10 font-semibold text-sm">
                    <span>Total Due</span>
                    <span className="font-mono">{formatMoney(total, currency)}</span>
                  </div>
                </div>
              );
            })()}

            <div className="space-y-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleCheckout(selectedPlan)}
                className="w-full h-11 rounded-xl text-xs font-semibold text-white flex items-center justify-center gap-2 transition hover:opacity-90 cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: accentHex }}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {submitting
                    ? "Processing…"
                    : status?.stripeLive || status?.razorpayLive
                      ? `Continue to ${currency === "INR" ? "Razorpay" : "Stripe"} Checkout`
                      : "Complete Instant Sandbox Upgrade"}
                </span>
              </button>
              <p className="text-[10.5px] text-center opacity-60 leading-relaxed">
                Billed by ML Dynamic Solutions Private Limited.{" "}
                {!(status?.stripeLive || status?.razorpayLive) &&
                  "Running in Sandbox Mode — add STRIPE_SECRET_KEY or RAZORPAY_KEY_ID to enable live charges."}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
