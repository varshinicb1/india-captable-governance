"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  AlertTriangle,
  Building2,
  Check,
  CreditCard,
  FileText,
  Lock,
  Receipt,
  RefreshCw,
  RotateCcw,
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
  const [lastUpdatedLabel, setLastUpdatedLabel] = React.useState<string | null>(null);
  const [recoveryError, setRecoveryError] = React.useState<{
    message: string;
    plan: PricingPlan;
    refId: string;
  } | null>(null);
  const [banner, setBanner] = React.useState<{
    text: string;
    undoPlanId?: "starter" | "pro" | "enterprise";
    undoCancel?: boolean;
  } | null>(null);

  const loadStatus = React.useCallback(async () => {
    try {
      const res = await fetch("/api/billing/status", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as BillingStatusPayload;
        setStatus(data);
        if (data.subscription.customerGstin) setGstin(data.subscription.customerGstin);
        setLastUpdatedLabel(`Synced ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
      }
    } catch {
      /* keep current UI state */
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
        setLastUpdatedLabel(`Synced ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleCheckout = async (plan: PricingPlan, isUndo = false) => {
    const previousPlanId = status?.subscription.planId ?? "starter";
    setSubmitting(true);
    setRecoveryError(null);
    if (!isUndo) setBanner(null);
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
        invoiceNumber?: string;
      };
      if (!res.ok) {
        setRecoveryError({
          message: json.error ?? "The payment gateway could not complete this request.",
          plan,
          refId: `ERR-${Date.now().toString(36).toUpperCase().slice(-6)}`,
        });
        return;
      }
      if (json.checkoutUrl) {
        window.location.assign(json.checkoutUrl);
        return;
      }
      setSelectedPlan(null);
      setBanner({
        text: isUndo
          ? `Restored workspace back to ${plan.name}.`
          : json.invoiceNumber
            ? `Upgraded to ${plan.name}. Invoice ${json.invoiceNumber} issued by ML Dynamic Solutions Private Limited.`
            : `Workspace switched to ${plan.name}.`,
        undoPlanId: !isUndo && previousPlanId !== plan.id ? previousPlanId : undefined,
      });
      await loadStatus();
    } catch {
      setRecoveryError({
        message: "Connection interrupted before checkout finished. Nothing was charged and your inputs are preserved.",
        plan,
        refId: `NET-${Date.now().toString(36).toUpperCase().slice(-6)}`,
      });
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
          text: cancel
            ? "Renewal paused — you keep full paid access until the end of your billing period."
            : "Auto-renewal resumed cleanly.",
          undoCancel: !cancel,
        });
        await loadStatus();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const currentPlanId = status?.subscription.planId ?? "starter";

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-10 space-y-10">
      {/* Cohesive Header with Calm System Status */}
      <div className="text-center max-w-2xl mx-auto space-y-4">
        <div className="inline-flex items-center gap-2 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white/80 dark:bg-zinc-900/80 px-3 py-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 shadow-2xs">
          <Building2 className="h-3.5 w-3.5" style={{ color: accentHex }} />
          <span>ML Dynamic Solutions Private Limited · {productName}</span>
          {lastUpdatedLabel && (
            <>
              <span className="text-zinc-300 dark:text-zinc-700">·</span>
              <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                {lastUpdatedLabel}
              </span>
            </>
          )}
        </div>

        <h1 className="text-3xl sm:text-[42px] font-semibold tracking-[-0.03em] leading-[1.08]">
          {headline}
        </h1>
        <p className="text-sm sm:text-[15px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
          {subheadline}
        </p>

        {/* Billing Interval & Currency Controls */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <div className="inline-flex items-center rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-1 text-xs font-medium shadow-2xs">
            <button
              type="button"
              onClick={() => setInterval("year")}
              className="rounded-full px-4 py-1.5 transition cursor-pointer"
              style={
                interval === "year"
                  ? { backgroundColor: accentHex, color: "#ffffff" }
                  : undefined
              }
            >
              Annual <span className="ml-1 text-[10px] font-semibold opacity-90">Save 20%</span>
            </button>
            <button
              type="button"
              onClick={() => setInterval("month")}
              className="rounded-full px-4 py-1.5 transition cursor-pointer"
              style={
                interval === "month"
                  ? { backgroundColor: accentHex, color: "#ffffff" }
                  : undefined
              }
            >
              Monthly
            </button>
          </div>

          <div className="inline-flex items-center rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-1 text-xs font-medium shadow-2xs">
            <button
              type="button"
              onClick={() => setCurrency("INR")}
              className={`rounded-full px-3 py-1.5 transition cursor-pointer ${
                currency === "INR"
                  ? "bg-zinc-100 dark:bg-zinc-800 font-semibold text-zinc-900 dark:text-white"
                  : "text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
              }`}
            >
              INR (₹ · UPI / GST)
            </button>
            <button
              type="button"
              onClick={() => setCurrency("USD")}
              className={`rounded-full px-3 py-1.5 transition cursor-pointer ${
                currency === "USD"
                  ? "bg-zinc-100 dark:bg-zinc-800 font-semibold text-zinc-900 dark:text-white"
                  : "text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
              }`}
            >
              USD ($ · Card)
            </button>
          </div>
        </div>
      </div>

      {/* Actionable Confirmation Banner with 1-Click Undo */}
      {banner && (
        <div className="mx-auto max-w-3xl rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-3">
          <span>{banner.text}</span>
          <div className="flex items-center gap-2 shrink-0">
            {banner.undoPlanId && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  const prev = plans.find((p) => p.id === banner.undoPlanId);
                  if (prev) void handleCheckout(prev, true);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition"
              >
                <RotateCcw className="h-3 w-3" />
                Undo change
              </button>
            )}
            {typeof banner.undoCancel === "boolean" && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleCancelToggle(banner.undoCancel!)}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition"
              >
                <RotateCcw className="h-3 w-3" />
                Undo
              </button>
            )}
            <button
              type="button"
              onClick={() => setBanner(null)}
              aria-label="Dismiss notification"
              className="cursor-pointer opacity-70 hover:opacity-100 p-0.5"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 3-Tier Cohesive Pricing Grid */}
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
              whileHover={{ y: -2 }}
              transition={{ type: "spring", stiffness: 380, damping: 30 }}
              className={`relative flex flex-col justify-between rounded-3xl border bg-white dark:bg-zinc-950/90 p-7 transition-shadow ${
                isPro
                  ? "border-2 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.22)]"
                  : "border-zinc-200 dark:border-zinc-800 shadow-[0_2px_12px_-6px_rgba(0,0,0,0.06)]"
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

                <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed min-h-[2.4rem]">
                  {plan.tagline}
                </p>

                <div className="pt-1">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-4xl font-semibold tracking-tight tabular-nums">
                      {formatMoney(unitPrice, currency)}
                    </span>
                    <span className="text-xs text-zinc-500">
                      {unitPrice === 0 ? "forever" : plan.perSeat ? "/ seat / mo" : "/ mo"}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-500">
                    {unitPrice === 0
                      ? "No credit card required"
                      : interval === "year"
                        ? `Billed annually${currency === "INR" ? " · +18% GST" : ""}`
                        : `Billed monthly${currency === "INR" ? " · +18% GST" : ""}`}
                  </p>
                </div>

                <ul className="space-y-2.5 pt-3 border-t border-zinc-200/80 dark:border-zinc-800 text-xs">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5">
                      <Check className="h-4 w-4 shrink-0 mt-0.5" style={{ color: accentHex }} />
                      <span className="text-zinc-700 dark:text-zinc-300 leading-snug">{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-7">
                {isCurrent ? (
                  <div className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 py-2.5 text-center text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                    Current Active Plan
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setRecoveryError(null);
                      if (plan.id === "starter") {
                        void handleCheckout(plan);
                      } else {
                        setSelectedPlan(plan);
                      }
                    }}
                    className={`w-full rounded-xl py-2.5 px-4 text-xs font-semibold transition cursor-pointer disabled:opacity-50 ${
                      isPro
                        ? "text-white hover:opacity-92"
                        : "border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-900"
                    }`}
                    style={isPro ? { backgroundColor: accentHex } : undefined}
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
          <div className="lg:col-span-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/90 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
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
                      <span className="text-zinc-700 dark:text-zinc-300">{u.label}</span>
                      <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                        {u.used} / {u.limit}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: accentHex }} />
                    </div>
                  </div>
                );
              })}
            </div>

            {status.subscription.planId !== "starter" && (
              <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs">
                <span className="text-zinc-500">
                  {status.subscription.cancelAtPeriodEnd ? "Ends" : "Renews"}{" "}
                  {new Date(status.subscription.currentPeriodEnd).toLocaleDateString()}
                </span>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleCancelToggle(!status.subscription.cancelAtPeriodEnd)}
                  className="font-medium underline text-zinc-700 dark:text-zinc-300 hover:opacity-80 cursor-pointer"
                >
                  {status.subscription.cancelAtPeriodEnd ? "Resume renewal" : "Cancel at period end"}
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/90 p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-zinc-500" />
                <h3 className="text-base font-semibold">Invoices · ML Dynamic Solutions Pvt Ltd</h3>
              </div>
              <span className="text-[11px] font-mono text-zinc-500">
                {status.stripeLive || status.razorpayLive ? "Automated Billing" : "GST & USD Invoice Billing"}
              </span>
            </div>

            {status.invoices.length === 0 ? (
              <p className="text-xs text-zinc-500 py-6 text-center">
                No paid invoices yet. Upgrade to Pro or Enterprise above to generate an instant GST-ready invoice.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[10.5px] uppercase tracking-wider text-zinc-500">
                      <th className="py-2 pr-3">Invoice</th>
                      <th className="py-2 px-3">Plan</th>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3 text-right">Total</th>
                      <th className="py-2 pl-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                    {status.invoices.map((inv) => (
                      <tr key={inv.id}>
                        <td className="py-2.5 pr-3 font-mono font-medium">{inv.invoiceNumber}</td>
                        <td className="py-2.5 px-3 capitalize">
                          {inv.planId} ({inv.interval})
                        </td>
                        <td className="py-2.5 px-3 text-zinc-500">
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
      <div className="rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/90 p-6 grid grid-cols-1 md:grid-cols-3 gap-6 text-xs">
        <div className="flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 shrink-0" style={{ color: accentHex }} />
          <div>
            <p className="font-semibold">Dual-Gateway Billing</p>
            <p className="text-zinc-500 mt-0.5 leading-relaxed">
              Supports Razorpay (UPI AutoPay, NetBanking, Indian cards) and Stripe (global cards) with idempotent HMAC webhooks.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <FileText className="h-5 w-5 shrink-0" style={{ color: accentHex }} />
          <div>
            <p className="font-semibold">GST-Compliant B2B Invoicing</p>
            <p className="text-zinc-500 mt-0.5 leading-relaxed">
              Issued by ML Dynamic Solutions Private Limited with 18% GST calculation and customer GSTIN capture for Input Tax Credit.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <Lock className="h-5 w-5 shrink-0" style={{ color: accentHex }} />
          <div>
            <p className="font-semibold">14-Day Refund Guarantee</p>
            <p className="text-zinc-500 mt-0.5 leading-relaxed">
              Cancel or undo plan changes anytime with 1 click. See our{" "}
              <Link href="/refund-policy" className="underline">
                Refund Policy
              </Link>
              .
            </p>
          </div>
        </div>
      </div>

      {/* Checkout Modal with Built-In Service Recovery Paradox UX */}
      {selectedPlan && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedPlan(null);
          }}
        >
          <div className="w-full max-w-md rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4" style={{ color: accentHex }} />
                <h3 className="text-base font-semibold">Upgrade to {selectedPlan.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlan(null)}
                aria-label="Close checkout"
                className="rounded-lg p-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Service Recovery Card inside Checkout (preserves all user inputs!) */}
            {recoveryError && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-3 text-xs">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold text-amber-900 dark:text-amber-200">
                      Nothing was charged — your details are preserved
                    </p>
                    <p className="text-amber-800/90 dark:text-amber-300/90 leading-relaxed">
                      {recoveryError.message}
                    </p>
                    <p className="font-mono text-[10px] opacity-70">Ref: {recoveryError.refId}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleCheckout(recoveryError.plan)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 px-3 py-1.5 text-[11px] font-semibold cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry Checkout
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCurrency((c) => (c === "INR" ? "USD" : "INR"));
                      setRecoveryError(null);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-600/30 px-3 py-1.5 text-[11px] font-medium cursor-pointer"
                  >
                    Switch to {currency === "INR" ? "USD Card" : "INR UPI/GST"}
                  </button>
                </div>
              </div>
            )}

            {selectedPlan.perSeat && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Team Seats</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={seats}
                  onChange={(e) => setSeats(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full h-10 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-transparent px-3 text-sm font-mono"
                />
              </div>
            )}

            {currency === "INR" && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Customer GSTIN <span className="text-zinc-400">(optional · 15-char Indian GSTIN)</span>
                </label>
                <input
                  type="text"
                  maxLength={15}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="29ABCDE1234F1Z5"
                  className="w-full h-10 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-transparent px-3 text-sm font-mono uppercase"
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
                <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 p-4 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-zinc-500">
                      {selectedPlan.name} ({interval === "year" ? "Annual" : "Monthly"})
                    </span>
                    <span className="font-mono">{formatMoney(sub, currency)}</span>
                  </div>
                  {currency === "INR" && (
                    <div className="flex justify-between">
                      <span className="text-zinc-500">GST (18%)</span>
                      <span className="font-mono">{formatMoney(tax, currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 border-t border-zinc-200 dark:border-zinc-800 font-semibold text-sm">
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
                      : "Activate Plan & Generate Invoice"}
                </span>
              </button>
              <p className="text-[10.5px] text-center text-zinc-500 leading-relaxed">
                Billed by ML Dynamic Solutions Private Limited · 14-day refund guarantee.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
