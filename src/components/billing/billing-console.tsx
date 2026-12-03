"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, CreditCard, FileText, Loader2, Receipt } from "lucide-react";
import { toast } from "sonner";
import { LIMIT_LABELS, PLANS, TRIAL_DAYS, type LimitKey, type PlanCode } from "@/lib/billing/catalog";
import { formatInr, formatInrExact, GST_STATES } from "@/lib/billing/gst";
import { Badge, Button, Field, Input, Modal, NoticeBanner, Select } from "@/components/ui/primitives";
import { PlanCards } from "./plan-cards";

interface SubView {
  id: string;
  planCode: PlanCode;
  planName: string;
  companies: number;
  status: string;
  changeKind: string;
  recurringPaise: number;
  trialEndsAt: string | null;
  startAt: string | null;
  currentStart: string | null;
  currentEnd: string | null;
  cancelAtPeriodEnd: boolean;
  pastDueSince: string | null;
  paymentUrl: string | null;
}

interface Overview {
  canManage: boolean;
  paymentsReady: boolean;
  testMode: boolean;
  supplier: { name: string; registered: boolean };
  profile: { legalName: string; billingEmail: string; gstin: string | null; stateCode: string | null; address: string };
  trialAvailable: boolean;
  entitlements: {
    plan: PlanCode;
    companies: number;
    source: "free" | "trial" | "subscription" | "comp" | "demo";
    limits: Record<LimitKey, number | null>;
    pastDue: boolean;
    halted: boolean;
    trialEndsAt: string | null;
    periodEnd: string | null;
  };
  current: SubView | null;
  scheduled: SubView | null;
  halted: SubView | null;
  usage: { companies: number };
  documents: Array<{ id: string; kind: "invoice" | "credit_note"; number: string; description: string; totalPaise: number; status: string; issuedAt: string }>;
}

interface Preview {
  kind: "new" | "upgrade" | "downgrade" | "renewal";
  recurringPaise: number;
  dueTodayPaise: number;
  creditPaise: number;
  startsAt: string | null;
}

type RazorpayHandlerResponse = { razorpay_payment_id: string; razorpay_subscription_id: string; razorpay_signature: string };
type RazorpayInstance = { open: () => void; on: (event: string, cb: (resp: { error?: { description?: string } }) => void) => void };
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

const date = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";

async function api<T = { ok: boolean }>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error || "Something went wrong. Please try again.");
  return json;
}

let checkoutScript: Promise<void> | null = null;
function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  checkoutScript ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      checkoutScript = null;
      reject(new Error("Couldn't load Razorpay. Check your connection and try again."));
    };
    document.body.appendChild(s);
  });
  return checkoutScript;
}

export function BillingConsole({ initialPlan, initialCompanies }: { initialPlan: PlanCode | null; initialCompanies: number }) {
  const [data, setData] = React.useState<Overview | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [companies, setCompanies] = React.useState(initialCompanies);
  const [choice, setChoice] = React.useState<{ code: PlanCode; preview: Preview | null; error: string | null } | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = React.useState(false);
  const [editingProfile, setEditingProfile] = React.useState(false);
  const opened = React.useRef(false);

  const refresh = React.useCallback(async () => {
    try {
      const next = await api<Overview>("/api/billing/status");
      setData(next);
      setLoadError(null);
      if (next.current?.planCode === "firm") setCompanies((c) => (opened.current ? c : next.current!.companies));
      return next;
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Couldn't load billing.");
      return null;
    }
  }, []);

  const choose = React.useCallback(async (code: PlanCode, n: number) => {
    setChoice({ code, preview: null, error: null });
    try {
      const r = await api<{ preview: Preview }>("/api/billing/preview", { planCode: code, companies: n });
      setChoice({ code, preview: r.preview, error: null });
    } catch (err) {
      setChoice({ code, preview: null, error: err instanceof Error ? err.message : "Couldn't price this plan." });
    }
  }, []);

  React.useEffect(() => {
    let live = true;
    api<Overview>("/api/billing/status")
      .then((d) => {
        if (!live) return;
        setData(d);
        if (initialPlan && initialPlan !== "free" && d.canManage && !d.trialAvailable && !opened.current) {
          opened.current = true;
          void choose(initialPlan, initialCompanies);
        }
      })
      .catch((err: unknown) => live && setLoadError(err instanceof Error ? err.message : "Couldn't load billing."));
    return () => {
      live = false;
    };
  }, [choose, initialPlan, initialCompanies]);

  if (loadError && !data) {
    return (
      <div className="page">
        <NoticeBanner tone="rose" title="Billing couldn't load">
          {loadError}
        </NoticeBanner>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="page flex items-center gap-2 text-sm text-fg-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading billing…
      </div>
    );
  }

  const ent = data.entitlements;
  const cur = data.current;
  const profileReady = Boolean(data.profile.legalName && data.profile.billingEmail && data.profile.stateCode);

  const startTrial = async (code: PlanCode) => {
    setBusy(`trial:${code}`);
    try {
      await api("/api/billing/trial", { planCode: code, companies: code === "firm" ? companies : undefined });
      toast.success(`Your ${TRIAL_DAYS}-day ${PLANS[code].name} trial has started.`);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't start the trial.");
    } finally {
      setBusy(null);
    }
  };

  const pay = async () => {
    if (!choice) return;
    if (!profileReady) {
      setEditingProfile(true);
      return;
    }
    setBusy("checkout");
    try {
      await loadCheckout();
      const { checkout } = await api<{
        checkout: { keyId: string; subscriptionId: string; description: string; prefill: { name: string; email: string } };
      }>("/api/billing/checkout", { planCode: choice.code, companies: choice.code === "firm" ? companies : undefined });
      const rzp = new window.Razorpay!({
        key: checkout.keyId,
        subscription_id: checkout.subscriptionId,
        name: "SutraLedger",
        description: checkout.description,
        prefill: { name: checkout.prefill.name, email: checkout.prefill.email },
        notes: { plan: choice.code },
        theme: { color: getComputedStyle(document.documentElement).getPropertyValue("--brand").trim() || "#3a49c0" },
        modal: { ondismiss: () => setBusy(null) },
        handler: async (resp: RazorpayHandlerResponse) => {
          setBusy("confirm");
          try {
            await api("/api/billing/confirm", resp);
            toast.success("Payment confirmed. Your plan is updated.");
            setChoice(null);
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "We'll confirm your payment shortly.");
          } finally {
            setBusy(null);
            await refresh();
          }
        },
      });
      rzp.on("payment.failed", (resp) => {
        toast.error(resp.error?.description || "The payment didn't go through. You haven't been charged.");
      });
      rzp.open();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't open checkout.");
      setBusy(null);
    }
  };

  const cancel = async (target: "plan" | "scheduled") => {
    setBusy(`cancel:${target}`);
    try {
      await api("/api/billing/cancel", { target });
      toast.success(target === "plan" ? "Your plan is cancelled." : "The scheduled change is cancelled.");
      setConfirmCancel(false);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't cancel.");
    } finally {
      setBusy(null);
    }
  };

  const companyLimit = ent.limits.companies;

  return (
    <div className="page space-y-10">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-2">
          <p className="text-xs font-medium text-fg-muted">Account</p>
          <h1 className="page-title text-fg">Plans and billing</h1>
          <p className="text-sm text-fg-secondary max-w-2xl leading-relaxed">
            Manage your plan, payment and GST invoices. Payments are processed by Razorpay; we never see or store card details.
          </p>
        </div>
        {data.testMode && <Badge tone="amber">Razorpay test mode</Badge>}
      </header>

      {/* Payment problems come first. */}
      {ent.pastDue && cur && (
        <NoticeBanner tone="rose" title="Your last payment didn't go through">
          Razorpay is retrying automatically and you still have full access. To avoid losing paid features,{" "}
          {cur.paymentUrl ? (
            <a href={cur.paymentUrl} target="_blank" rel="noopener noreferrer" className="underline font-medium">
              update your payment method
            </a>
          ) : (
            "update your payment method from the link in Razorpay's email"
          )}
          .
        </NoticeBanner>
      )}
      {ent.halted && data.halted && (
        <NoticeBanner tone="rose" title={`Your ${data.halted.planName} plan is paused`}>
          Every payment retry failed, so your workspace is on Free limits. Nothing has been deleted.{" "}
          {data.halted.paymentUrl ? (
            <a href={data.halted.paymentUrl} target="_blank" rel="noopener noreferrer" className="underline font-medium">
              Pay now to restore it
            </a>
          ) : (
            "Choose a plan below to restore it"
          )}
          .
        </NoticeBanner>
      )}
      {!data.paymentsReady && data.canManage && (
        <NoticeBanner tone="blue" title="Online payments aren't switched on yet">
          Trials work now. To take payments, add the Razorpay keys to the server environment (see docs/BILLING.md).
        </NoticeBanner>
      )}

      <section className="grid gap-4 lg:grid-cols-3">
        <div className="surface-card rounded-2xl p-5 space-y-4 lg:col-span-2">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs text-fg-muted">Current plan</p>
              <p className="text-xl font-semibold tracking-tight text-fg">
                {PLANS[ent.plan].name}
                {ent.plan === "firm" && <span className="text-fg-muted font-normal"> · {ent.companies} client companies</span>}
              </p>
            </div>
            <PlanStatusBadge data={data} />
          </div>
          <p className="text-[13px] text-fg-secondary leading-relaxed">
            <CurrentPlanLine data={data} />
          </p>
          {data.scheduled && (
            <div className="rounded-xl border border-line bg-surface-subtle px-4 py-3 text-[13px] flex flex-wrap items-center justify-between gap-3">
              <span className="text-fg-secondary">
                {data.scheduled.planName}
                {data.scheduled.planCode === "firm" ? ` for ${data.scheduled.companies} companies` : ""} starts on{" "}
                {date(data.scheduled.startAt)} at {formatInr(data.scheduled.recurringPaise)} {PLANS[data.scheduled.planCode].period === "monthly" ? "a month" : "a year"}.
              </span>
              {data.canManage && (
                <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => cancel("scheduled")}>
                  Cancel this change
                </Button>
              )}
            </div>
          )}
          {data.canManage && (cur || data.scheduled) && !(cur?.cancelAtPeriodEnd && !data.scheduled) && (
            <div className="pt-1">
              <Button variant="ghost" size="sm" onClick={() => setConfirmCancel(true)} disabled={busy !== null}>
                Cancel plan
              </Button>
            </div>
          )}
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-3">
          <p className="text-xs text-fg-muted">Usage</p>
          <UsageBar label={LIMIT_LABELS.companies} used={data.usage.companies} limit={companyLimit} />
          <ul className="text-[13px] text-fg-secondary space-y-1 pt-1">
            {(["stakeholdersPerCompany", "dataRoomLinksPerCompany", "teamMembers"] as LimitKey[]).map((k) => (
              <li key={k} className="flex justify-between gap-3">
                <span>{LIMIT_LABELS[k]}</span>
                <span className="font-num tabular-nums text-fg">{ent.limits[k] === null ? "Unlimited" : ent.limits[k]}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight text-fg">Choose a plan</h2>
          <Link href="/pricing" className="text-xs text-fg-muted underline">
            Compare plans
          </Link>
        </div>
        <PlanCards
          companies={companies}
          onCompaniesChange={setCompanies}
          currentPlan={ent.source === "subscription" || ent.source === "trial" ? ent.plan : ent.plan === "free" ? "free" : null}
          renderAction={(code) => {
            if (!data.canManage) return <p className="text-xs text-fg-muted">Ask an owner or billing admin to change the plan.</p>;
            if (code === "free") return null;
            const same = cur && cur.status !== "trialing" && cur.planCode === code && (code !== "firm" || cur.companies === companies) && !cur.cancelAtPeriodEnd;
            return (
              <div className="space-y-2">
                <Button className="w-full" disabled={busy !== null || Boolean(same) || !data.paymentsReady} onClick={() => choose(code, companies)}>
                  {same ? "Your plan" : cur && cur.status !== "trialing" && cur.planCode === code ? (cur.cancelAtPeriodEnd ? "Renew" : "Change companies") : `Choose ${PLANS[code].name}`}
                </Button>
                {data.trialAvailable && (
                  <Button className="w-full" variant="secondary" disabled={busy !== null} onClick={() => startTrial(code)}>
                    {busy === `trial:${code}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                    Start {TRIAL_DAYS}-day free trial
                  </Button>
                )}
              </div>
            );
          }}
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-5">
        <div className="surface-card rounded-2xl p-5 space-y-4 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-fg flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-fg-muted" /> Billing details
            </h2>
            {data.canManage && (
              <Button size="sm" variant="secondary" onClick={() => setEditingProfile(true)}>
                {profileReady ? "Edit" : "Add"}
              </Button>
            )}
          </div>
          {profileReady ? (
            <dl className="text-[13px] space-y-2">
              <Row k="Legal name" v={data.profile.legalName} />
              <Row k="GSTIN" v={data.profile.gstin ?? "Not registered"} />
              <Row k="Place of supply" v={GST_STATES[data.profile.stateCode!] ?? ""} />
              <Row k="Invoices sent to" v={data.profile.billingEmail} />
            </dl>
          ) : (
            <p className="text-[13px] text-fg-muted">Add the name, state and GSTIN to print on your GST invoices. You need these before paying.</p>
          )}
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-4 lg:col-span-3">
          <h2 className="text-base font-semibold text-fg flex items-center gap-2">
            <Receipt className="h-4 w-4 text-fg-muted" /> Invoices
          </h2>
          {data.documents.length === 0 ? (
            <p className="text-[13px] text-fg-muted">Your GST invoices will appear here after your first payment.</p>
          ) : (
            <div className="overflow-x-auto -mx-1">
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="text-xs text-fg-muted border-b border-line">
                    <th className="py-2 px-1 font-medium">Number</th>
                    <th className="py-2 px-1 font-medium">Date</th>
                    <th className="py-2 px-1 font-medium text-right">Amount</th>
                    <th className="py-2 px-1 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {data.documents.map((d) => (
                    <tr key={d.id}>
                      <td className="py-2.5 px-1">
                        <Link href={`/billing/documents/${d.id}`} className="inline-flex items-center gap-1.5 font-mono text-xs hover:underline">
                          <FileText className="h-3.5 w-3.5 text-fg-muted" />
                          {d.number}
                        </Link>
                        {d.kind === "credit_note" && <span className="ml-2 text-xs text-fg-muted">Credit note</span>}
                      </td>
                      <td className="py-2.5 px-1 text-fg-secondary">{date(d.issuedAt)}</td>
                      <td className="py-2.5 px-1 text-right font-num tabular-nums">
                        {d.kind === "credit_note" ? "−" : ""}
                        {formatInrExact(d.totalPaise)}
                      </td>
                      <td className="py-2.5 px-1 text-right">
                        <DocStatus status={d.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <ChangeModal
        choice={choice}
        companies={companies}
        busy={busy}
        profileReady={profileReady}
        onClose={() => setChoice(null)}
        onPay={pay}
      />

      <Modal open={confirmCancel} onOpenChange={setConfirmCancel} title="Cancel your plan?">
        <div className="space-y-4 text-[13px] text-fg-secondary">
          <p>
            {cur?.status === "trialing"
              ? "Your trial ends now and the workspace moves to Free."
              : cur?.status === "past_due" || data.halted
                ? "The subscription stops now. The workspace moves to Free."
                : `You keep ${cur ? PLANS[cur.planCode].name : "your plan"} until ${date(cur?.currentEnd ?? null)}. After that the workspace moves to Free and no further payments are taken.`}{" "}
            Your companies and documents are kept.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmCancel(false)}>
              Keep plan
            </Button>
            <Button variant="danger" disabled={busy !== null} onClick={() => cancel("plan")}>
              {busy === "cancel:plan" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Cancel plan
            </Button>
          </div>
        </div>
      </Modal>

      {editingProfile && (
        <ProfileModal
          open
          onOpenChange={setEditingProfile}
          profile={data.profile}
          onSaved={async () => {
            setEditingProfile(false);
            await refresh();
          }}
        />
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-fg-muted">{k}</dt>
      <dd className="text-fg text-right break-all">{v}</dd>
    </div>
  );
}

function DocStatus({ status }: { status: string }) {
  if (status === "paid") return <Badge tone="emerald">Paid</Badge>;
  if (status === "refunded") return <Badge tone="neutral">Refunded</Badge>;
  if (status === "refund_failed") return <Badge tone="rose">Refund pending review</Badge>;
  return <Badge tone="amber">Refund in progress</Badge>;
}

function PlanStatusBadge({ data }: { data: Overview }) {
  const ent = data.entitlements;
  if (ent.halted) return <Badge tone="rose">Paused</Badge>;
  if (ent.pastDue) return <Badge tone="rose">Payment failed</Badge>;
  if (ent.source === "trial") return <Badge tone="violet">Trial</Badge>;
  if (ent.source === "comp") return <Badge tone="blue">Complimentary</Badge>;
  if (ent.source === "demo") return <Badge tone="neutral">Demo workspace</Badge>;
  if (data.current?.cancelAtPeriodEnd) return <Badge tone="amber">Ends {date(data.current.currentEnd)}</Badge>;
  if (ent.source === "subscription") return <Badge tone="emerald">Active</Badge>;
  return <Badge tone="neutral">Free</Badge>;
}

function CurrentPlanLine({ data }: { data: Overview }) {
  const ent = data.entitlements;
  const cur = data.current;
  if (ent.source === "trial") return <>Your free trial ends on {date(ent.trialEndsAt)}. Choose a plan to keep these features afterwards.</>;
  if (ent.source === "comp") return <>Complimentary access{ent.periodEnd ? ` until ${date(ent.periodEnd)}` : ""}.</>;
  if (ent.source === "demo") return <>This synthetic demo workspace has the Firm plan so you can try every feature.</>;
  if (cur && ent.source === "subscription") {
    const unit = PLANS[cur.planCode].period === "monthly" ? "a month" : "a year";
    if (cur.cancelAtPeriodEnd) return <>Cancelled. You keep this plan until {date(cur.currentEnd)}, then the workspace moves to Free.</>;
    if (cur.status === "authenticated") return <>Payment method authorised. Billing starts shortly at {formatInr(cur.recurringPaise)} {unit} including GST.</>;
    return (
      <>
        {formatInr(cur.recurringPaise)} {unit} including GST. Renews automatically on {date(cur.currentEnd)}.
      </>
    );
  }
  return <>Free for one company and up to 25 stakeholders. Upgrade any time.</>;
}

function UsageBar({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const pct = limit === null ? 0 : Math.min(100, Math.round((used / Math.max(limit, 1)) * 100));
  const over = limit !== null && used > limit;
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between text-[13px]">
        <span className="text-fg-secondary">{label}</span>
        <span className="font-num tabular-nums text-fg">
          {used} / {limit === null ? "Unlimited" : limit}
        </span>
      </div>
      {limit !== null && (
        <div className="h-1.5 rounded-full bg-surface-subtle overflow-hidden">
          <div className={over ? "h-full bg-rose-500" : "h-full bg-accent"} style={{ width: `${pct}%` }} />
        </div>
      )}
      {over && (
        <p className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1">
          <AlertTriangle className="h-3.5 w-3.5" /> Over your plan. Existing companies stay; you can&apos;t add new ones.
        </p>
      )}
    </div>
  );
}

function ChangeModal({
  choice,
  companies,
  busy,
  profileReady,
  onClose,
  onPay,
}: {
  choice: { code: PlanCode; preview: Preview | null; error: string | null } | null;
  companies: number;
  busy: string | null;
  profileReady: boolean;
  onClose: () => void;
  onPay: () => void;
}) {
  const plan = choice ? PLANS[choice.code] : null;
  const p = choice?.preview;
  const unit = plan?.period === "monthly" ? "a month" : "a year";
  return (
    <Modal
      open={Boolean(choice)}
      onOpenChange={(o) => !o && onClose()}
      title={plan ? `${p?.kind === "downgrade" ? "Switch" : p?.kind === "renewal" ? "Renew" : "Subscribe"} to ${plan.name}` : ""}
      description={plan?.perCompany ? `${companies} client ${companies === 1 ? "company" : "companies"}` : plan?.buyer}
    >
      {choice?.error ? (
        <NoticeBanner tone="rose" title="Can't change to this plan">
          {choice.error}
        </NoticeBanner>
      ) : !p ? (
        <p className="flex items-center gap-2 text-sm text-fg-muted">
          <Loader2 className="h-4 w-4 animate-spin" /> Working out the price…
        </p>
      ) : (
        <div className="space-y-5 text-[13px]">
          <dl className="space-y-2">
            <div className="flex justify-between">
              <dt className="text-fg-secondary">Price</dt>
              <dd className="font-num tabular-nums text-fg">
                {formatInrExact(p.recurringPaise)} {unit}, GST included
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-fg-secondary">Due today</dt>
              <dd className="font-num tabular-nums text-fg font-medium">{formatInrExact(p.dueTodayPaise)}</dd>
            </div>
            {p.creditPaise > 0 && (
              <div className="flex justify-between">
                <dt className="text-fg-secondary">Refund for unused time on your current plan</dt>
                <dd className="font-num tabular-nums text-emerald-700 dark:text-emerald-400">−{formatInrExact(p.creditPaise)}</dd>
              </div>
            )}
          </dl>
          <p className="text-fg-muted leading-relaxed">
            {p.kind === "upgrade" && "The new plan starts now. We cancel your current plan and refund its unused part to your original payment method within 5 to 7 working days."}
            {p.kind === "downgrade" && `The new plan starts on ${date(p.startsAt)}, when your current paid period ends. You authorise the payment method now and aren't charged until then.`}
            {p.kind === "renewal" && `This plan starts on ${date(p.startsAt)}, when your current one ends.`}
            {p.kind === "new" && (p.startsAt ? `Your trial continues. The first charge is on ${date(p.startsAt)}, when the trial ends.` : "You're charged now, then automatically each period until you cancel.")}{" "}
            Razorpay may place a small refundable authorisation on your card.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Not now
            </Button>
            <Button disabled={busy !== null} onClick={onPay}>
              {(busy === "checkout" || busy === "confirm") && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {profileReady ? "Continue to payment" : "Add billing details"}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function ProfileModal({
  open,
  onOpenChange,
  profile,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  profile: Overview["profile"];
  onSaved: () => void;
}) {
  // Mounted fresh each time it opens (see the caller), so the form starts from the saved values.
  const [form, setForm] = React.useState({ ...profile, gstin: profile.gstin ?? "", stateCode: profile.stateCode ?? "" });
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api("/api/billing/profile", { ...form, gstin: form.gstin.trim() || null });
      toast.success("Billing details saved.");
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Billing details" description="Printed on your GST invoices.">
      <form onSubmit={save} className="space-y-4">
        <Field label="Legal name">
          <Input required maxLength={200} value={form.legalName} onChange={set("legalName")} autoComplete="organization" />
        </Field>
        <Field label="GSTIN (optional)" hint="Add it to claim input tax credit. The state is taken from the GSTIN.">
          <Input maxLength={15} value={form.gstin} onChange={set("gstin")} placeholder="27AAPFU0939F1ZV" className="font-mono uppercase" />
        </Field>
        {!form.gstin.trim() && (
          <Field label="State (place of supply)">
            <Select required value={form.stateCode} onChange={set("stateCode")}>
              <option value="">Choose a state</option>
              {Object.entries(GST_STATES)
                .sort((a, b) => a[1].localeCompare(b[1]))
                .map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
            </Select>
          </Field>
        )}
        <Field label="Billing address">
          <Input maxLength={500} value={form.address} onChange={set("address")} autoComplete="street-address" />
        </Field>
        <Field label="Send invoices to">
          <Input required type="email" maxLength={254} value={form.billingEmail} onChange={set("billingEmail")} autoComplete="email" />
        </Field>
        {error && <p className="text-[13px] text-rose-600 dark:text-rose-400">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}
