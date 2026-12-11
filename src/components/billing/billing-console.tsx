"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, CreditCard, FileText, Loader2, Lock, Receipt } from "lucide-react";
import { toast } from "sonner";
import { GST_REGISTERED } from "@/lib/legal/company";
import { FAMILIES, gstPaise, LIMIT_LABELS, periodPricePaise, PLANS, rupees, TRIAL_DAYS, type LimitKey, type PaidPlanCode, type PlanCode } from "@/lib/billing/catalog";
import { SITE } from "@/lib/site";
import { formatInr, formatInrExact, GST_STATES } from "@/lib/billing/gst";
import { Badge, Button, Field, Input, Modal, NoticeBanner, Select } from "@/components/ui/primitives";
import { ClientCountInput, FamilyTabs, GstSwitch, PlanCards, PricingStyles, type Family } from "./plan-cards";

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
  verifyEmailToManage?: boolean;
  paymentsReady: boolean;
  testMode: boolean;
  supplier: { name: string; registered: boolean };
  profile: { legalName: string; billingEmail: string; gstin: string | null; stateCode: string | null; address: string };
  trialAvailable: boolean;
  entitlements: {
    plan: PlanCode;
    companies: number;
    source: "free" | "trial" | "subscription" | "comp" | "demo";
    readOnly: boolean;
    limits: Record<LimitKey, number | null>;
    pastDue: boolean;
    halted: boolean;
    trialEndsAt: string | null;
    periodEnd: string | null;
  };
  current: SubView | null;
  scheduled: SubView | null;
  halted: SubView | null;
  usage: { companies: number; teamMembers: number };
  orgKind: "practice" | "company";
  referredBy?: string | null;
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
  const [clients, setClients] = React.useState(initialCompanies);
  const [family, setFamily] = React.useState<Family | null>(initialPlan && PLANS[initialPlan].family !== "none" ? (PLANS[initialPlan].family as Family) : null);
  const [showGst, setShowGst] = React.useState(true);
  const [choice, setChoice] = React.useState<{ code: PaidPlanCode; companies: number; preview: Preview | null; error: string | null } | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = React.useState(false);
  const [editingProfile, setEditingProfile] = React.useState(false);
  const opened = React.useRef(false);
  const plansRef = React.useRef<HTMLElement | null>(null);

  const refresh = React.useCallback(async () => {
    try {
      const next = await api<Overview>("/api/billing/status");
      setData(next);
      setLoadError(null);
      return next;
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Couldn't load billing.");
      return null;
    }
  }, []);

  const choose = React.useCallback(async (code: PaidPlanCode, n: number) => {
    setChoice({ code, companies: n, preview: null, error: null });
    try {
      const r = await api<{ preview: Preview }>("/api/billing/preview", { planCode: code, companies: PLANS[code].perCompany ? n : undefined });
      setChoice({ code, companies: n, preview: r.preview, error: null });
    } catch (err) {
      setChoice({ code, companies: n, preview: null, error: err instanceof Error ? err.message : "Couldn't price this plan." });
    }
  }, []);

  React.useEffect(() => {
    let live = true;
    api<Overview>("/api/billing/status")
      .then((d) => {
        if (!live) return;
        setData(d);
        const curCode = d.current?.planCode;
        if (curCode && PLANS[curCode].perCompany) setClients(d.current!.companies);
        setFamily((f) => f ?? (curCode && PLANS[curCode].family !== "none" ? (PLANS[curCode].family as Family) : d.orgKind === "practice" ? "practice" : "company"));
        if (initialPlan && initialPlan !== "free" && initialPlan !== "trial" && d.canManage && !opened.current) {
          opened.current = true;
          void choose(initialPlan as PaidPlanCode, initialCompanies);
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
  if (!data || !family) {
    return (
      <div className="page flex items-center gap-2 text-sm text-fg-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading billing…
      </div>
    );
  }

  const ent = data.entitlements;
  const cur = data.current;
  const profileReady = Boolean(data.profile.legalName && data.profile.billingEmail && data.profile.stateCode);
  const toPlans = () => plansRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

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
      }>("/api/billing/checkout", { planCode: choice.code, companies: PLANS[choice.code].perCompany ? choice.companies : undefined });
      const rzp = new window.Razorpay!({
        key: checkout.keyId,
        subscription_id: checkout.subscriptionId,
        name: SITE.name,
        description: checkout.description,
        prefill: { name: checkout.prefill.name, email: checkout.prefill.email },
        notes: { plan: choice.code },
        theme: { color: getComputedStyle(document.documentElement).getPropertyValue("--text-primary").trim() || "#1b2733" },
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

  const shownPlan: PlanCode = ent.source === "free" ? "free" : ent.plan;
  const planName = PLANS[shownPlan].name;

  return (
    <div className="page space-y-10">
      <PricingStyles />
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="page-title text-fg">Plan and billing</h1>
          <p className="text-[14px] text-fg-secondary max-w-2xl leading-relaxed">
            Your plan, payments and invoices. Payments run through Razorpay; we never see your card.
          </p>
        </div>
        {data.testMode && (
          <span className="self-start sm:self-auto">
            <Badge tone="amber">Razorpay test mode</Badge>
          </span>
        )}
      </header>

      {/* What needs attention comes first. */}
      {ent.readOnly && !ent.halted && (
        <NoticeBanner tone="rose" title="Your free trial has ended">
          The workspace is read-only, and everything in it is safe. Choose a plan to keep working.{" "}
          <button type="button" onClick={toPlans} className="underline font-medium">
            See plans
          </button>
        </NoticeBanner>
      )}
      {ent.pastDue && cur && (
        <NoticeBanner tone="rose" title="Your last payment didn't go through">
          Razorpay is retrying automatically and you still have full access. To avoid an interruption,{" "}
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
          Every payment retry failed, so the workspace is read-only. Nothing has been deleted.{" "}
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
        <NoticeBanner tone="blue" title="Online payments open soon">
          Until they do, your workspace keeps full access. Questions about plans or invoices: billing@mldynamic.com.
        </NoticeBanner>
      )}

      <section className="grid gap-4 lg:grid-cols-3">
        <div className="surface-card rounded-[22px] p-6 space-y-5 lg:col-span-2">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <p className="text-[12.5px] text-fg-muted">Current plan</p>
              <p className="text-[24px] leading-tight font-semibold tracking-tight text-fg">
                {planName}
                {PLANS[shownPlan].perCompany && <span className="text-fg-muted font-normal text-[17px]"> · {ent.companies} clients</span>}
              </p>
            </div>
            <PlanStatusBadge data={data} />
          </div>
          {ent.source === "trial" && ent.trialEndsAt && <TrialMeter endsAt={ent.trialEndsAt} />}
          <p className="text-[13.5px] text-fg-secondary leading-relaxed">
            <CurrentPlanLine data={data} />
          </p>
          {data.scheduled && (
            <div className="rounded-2xl bg-surface-subtle px-4 py-3 text-[13px] flex flex-wrap items-center justify-between gap-3">
              <span className="text-fg-secondary">
                {data.scheduled.planName}
                {PLANS[data.scheduled.planCode].perCompany ? ` for ${data.scheduled.companies} clients` : ""} starts on {date(data.scheduled.startAt)} at{" "}
                {formatInr(data.scheduled.recurringPaise)} a month{GST_REGISTERED ? " with GST" : ""}.
              </span>
              {data.canManage && (
                <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => cancel("scheduled")}>
                  Cancel this change
                </Button>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {data.canManage && (ent.source !== "subscription" || ent.readOnly) && (
              <Button onClick={toPlans}>{ent.source === "trial" ? "Choose a plan" : "See plans"}</Button>
            )}
            {data.canManage && (cur || data.scheduled) && !(cur?.cancelAtPeriodEnd && !data.scheduled) && (
              <Button variant="ghost" size="sm" onClick={() => setConfirmCancel(true)} disabled={busy !== null}>
                Cancel plan
              </Button>
            )}
          </div>
          {data.canManage && ent.source !== "comp" && ent.source !== "demo" && <AccessCodeForm onApplied={() => void refresh()} />}
        </div>

        <div className="surface-card rounded-[22px] p-6 space-y-4">
          <p className="text-[12.5px] text-fg-muted">Usage</p>
          <UsageBar label={LIMIT_LABELS.companies} used={data.usage.companies} limit={ent.limits.companies} readOnly={ent.readOnly} />
          <UsageBar label={LIMIT_LABELS.teamMembers} used={data.usage.teamMembers} limit={ent.limits.teamMembers} readOnly={ent.readOnly} />
          <div className="flex justify-between gap-3 text-[13px] pt-1">
            <span className="text-fg-secondary">{LIMIT_LABELS.stakeholdersPerCompany}</span>
            <span className="font-num tabular-nums text-fg">
              {ent.limits.stakeholdersPerCompany === null ? "Unlimited" : ent.limits.stakeholdersPerCompany}
            </span>
          </div>
        </div>
      </section>

      <section ref={plansRef} className="space-y-5 scroll-mt-24" aria-labelledby="plans-heading">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <h2 id="plans-heading" className="text-[20px] font-semibold tracking-tight text-fg">
            {ent.source === "subscription" ? "Change plan" : "Choose a plan"}
          </h2>
          <FamilyTabs value={family} onChange={setFamily} />
        </div>
        {family === "practice" && <ClientCountInput value={clients} onChange={setClients} />}
        <PlanCards
          family={family}
          clients={clients}
          showGst={showGst}
          currentPlan={ent.source === "subscription" ? ent.plan : null}
          renderAction={(code, companies) => {
            if (!data.canManage)
              return data.verifyEmailToManage ? (
                <p className="text-[13px] text-fg-muted text-center">
                  Confirm your email to choose a plan.{" "}
                  <Link href="/account" className="font-medium text-fg underline underline-offset-2">Resend the link</Link>
                </p>
              ) : (
                <p className="text-[13px] text-fg-muted text-center">Ask an owner or billing admin to change the plan.</p>
              );
            const live = cur && cur.status !== "trialing";
            const same = live && cur.planCode === code && (!PLANS[code].perCompany || cur.companies === companies) && !cur.cancelAtPeriodEnd;
            const label = same
              ? "Your plan"
              : live && cur.planCode === code
                ? cur.cancelAtPeriodEnd
                  ? "Renew"
                  : "Change client count"
                : live
                  ? `Switch to ${PLANS[code].short}`
                  : `Choose ${PLANS[code].short}`;
            return (
              <Button
                className="w-full h-11 justify-center text-center"
                variant={PLANS[code].level === 2 && !same ? "primary" : "secondary"}
                disabled={busy !== null || Boolean(same) || !data.paymentsReady}
                onClick={() => choose(code, companies)}
              >
                {label}
              </Button>
            );
          }}
        />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <GstSwitch value={showGst} onChange={setShowGst} />
          <Link href={`/pricing?for=${family}`} className="text-[12.5px] text-fg-muted underline">
            Compare every feature
          </Link>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-5">
        <div className="surface-card rounded-[22px] p-6 space-y-4 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-fg flex items-center gap-2">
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
              {data.referredBy && <Row k="Referred by" v={`${data.referredBy} (a Stakethread partner, paid a share of your fee)`} />}
            </dl>
          ) : (
            <p className="text-[13px] text-fg-muted leading-relaxed">Add the legal name and state (and GSTIN, if you have one) to print on your invoices. You need these before paying.</p>
          )}
        </div>

        <div className="surface-card rounded-[22px] p-6 space-y-4 lg:col-span-3">
          <h2 className="text-[15px] font-semibold text-fg flex items-center gap-2">
            <Receipt className="h-4 w-4 text-fg-muted" /> Invoices
          </h2>
          {data.documents.length === 0 ? (
            <p className="text-[13px] text-fg-muted">Your invoices appear here after your first payment.</p>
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

      <ChangeModal choice={choice} busy={busy} profileReady={profileReady} onClose={() => setChoice(null)} onPay={pay} />

      <Modal open={confirmCancel} onOpenChange={setConfirmCancel} title="Cancel your plan?">
        <div className="space-y-4 text-[13px] text-fg-secondary">
          <p>
            {cur?.status === "trialing"
              ? "Your trial ends now and the workspace becomes read-only."
              : cur?.status === "past_due" || data.halted
                ? "The subscription stops now and the workspace becomes read-only."
                : `You keep ${cur ? PLANS[cur.planCode].name : "your plan"} until ${date(cur?.currentEnd ?? null)}. After that the workspace becomes read-only and no further payments are taken.`}{" "}
            Your companies and documents are kept, and you can come back any time.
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

function AccessCodeForm({ onApplied }: { onApplied: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [code, setCode] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-[13px] text-fg-secondary underline hover:text-fg">
        Have an access code?
      </button>
    );
  }
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/billing/access-code", { code: code.trim() });
      setCode("");
      setOpen(false);
      onApplied();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code didn't work.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-2 max-w-md">
      <label className="block space-y-1.5">
        <span className="block text-[13px] font-medium text-fg-secondary">Access code</span>
        <div className="flex gap-2">
          <input
            className="field flex-1 min-w-0"
            autoComplete="off"
            spellCheck={false}
            maxLength={64}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="ST-XXXXX-XXXXX-XXXXX-XXXXX"
            required
          />
          <Button type="submit" size="sm" variant="secondary" disabled={busy || !code.trim()}>
            {busy ? "Checking…" : "Apply code"}
          </Button>
        </div>
      </label>
      {error && (
        <p role="alert" className="text-[12.5px] text-late">
          {error}
        </p>
      )}
    </form>
  );
}

function TrialMeter({ endsAt }: { endsAt: string }) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const end = new Date(endsAt).getTime();
  const total = TRIAL_DAYS * 86_400_000;
  const left = Math.max(0, end - now);
  const days = Math.floor(left / 86_400_000);
  const hours = Math.floor((left % 86_400_000) / 3_600_000);
  const pct = Math.min(100, Math.max(0, ((total - left) / total) * 100));
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between text-[13px]">
        <span className="text-fg font-medium">
          {days > 0 ? `${days} day${days === 1 ? "" : "s"} ${hours} h left` : `${hours} hour${hours === 1 ? "" : "s"} left`}
        </span>
        <span className="text-fg-muted">Ends {new Date(endsAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
      </div>
      <div className="h-1.5 rounded-full bg-surface-subtle overflow-hidden">
        <div className="h-full rounded-full bg-fg transition-[width] duration-700" style={{ width: `${pct}%` }} />
      </div>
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
  if (ent.readOnly) return <Badge tone="rose">Read-only</Badge>;
  if (ent.source === "trial") return <Badge tone="amber">Free trial</Badge>;
  if (ent.source === "comp") return <Badge tone="blue">Complimentary</Badge>;
  if (ent.source === "demo") return <Badge tone="neutral">Demo workspace</Badge>;
  if (data.current?.cancelAtPeriodEnd) return <Badge tone="amber">Ends {date(data.current.currentEnd)}</Badge>;
  if (ent.source === "subscription") return <Badge tone="emerald">Active</Badge>;
  return <Badge tone="neutral">No plan</Badge>;
}

function CurrentPlanLine({ data }: { data: Overview }) {
  const ent = data.entitlements;
  const cur = data.current;
  if (ent.readOnly) return <>You can still view and export everything. Adding or changing anything needs a plan.</>;
  if (ent.source === "trial") {
    if (data.scheduled) return <>Every feature is on. Your chosen plan starts when the trial ends, and that&apos;s your first charge.</>;
    return <>Every feature is on. Pick a plan before the trial ends to keep working without a break; you won&apos;t be charged until it ends.</>;
  }
  if (ent.source === "comp") return <>Complimentary access{ent.periodEnd ? ` until ${date(ent.periodEnd)}` : ""}.</>;
  if (ent.source === "demo") return <>This synthetic demo workspace has every feature so you can try them all.</>;
  if (cur && ent.source === "subscription") {
    if (cur.cancelAtPeriodEnd) return <>Cancelled. You keep this plan until {date(cur.currentEnd)}, then the workspace becomes read-only.</>;
    const ex = periodPricePaise(cur.planCode, cur.companies);
    if (cur.status === "authenticated") return <>Payment method authorised. Billing starts shortly at {formatInr(cur.recurringPaise)} a month{GST_REGISTERED ? " with GST" : ""}.</>;
    return (
      <>
        Next charge <span className="font-num tabular-nums text-fg font-medium">{formatInr(cur.recurringPaise)}</span> on {date(cur.currentEnd)}{GST_REGISTERED ? ` (${rupees(ex)} + ${rupees(gstPaise(ex))} GST)` : ""}. Renews
        monthly until you cancel.
      </>
    );
  }
  return <>Choose a plan to start.</>;
}

function UsageBar({ label, used, limit, readOnly }: { label: string; used: number; limit: number | null; readOnly?: boolean }) {
  const pct = limit === null ? 0 : Math.min(100, Math.round((used / Math.max(limit, 1)) * 100));
  const over = !readOnly && limit !== null && used > limit;
  const full = !readOnly && limit !== null && used >= limit;
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between text-[13px]">
        <span className="text-fg-secondary">{label}</span>
        <span className="font-num tabular-nums text-fg">
          {readOnly ? (
            <span className="inline-flex items-center gap-1 text-fg-muted">
              <Lock className="h-3 w-3" /> {used}
            </span>
          ) : (
            <>
              {used} / {limit === null ? "Unlimited" : limit}
            </>
          )}
        </span>
      </div>
      {limit !== null && !readOnly && (
        <div className="h-1.5 rounded-full bg-surface-subtle overflow-hidden">
          <div className={over ? "h-full rounded-full bg-late" : "h-full rounded-full bg-fg"} style={{ width: `${pct}%` }} />
        </div>
      )}
      {over ? (
        <p className="text-xs text-late flex items-center gap-1">
          <AlertTriangle className="h-3.5 w-3.5" /> Over your plan. Existing ones stay; you can&apos;t add more.
        </p>
      ) : full ? (
        <p className="text-xs text-fg-muted">At your plan&apos;s limit.</p>
      ) : null}
    </div>
  );
}

function ChangeModal({
  choice,
  busy,
  profileReady,
  onClose,
  onPay,
}: {
  choice: { code: PaidPlanCode; companies: number; preview: Preview | null; error: string | null } | null;
  busy: string | null;
  profileReady: boolean;
  onClose: () => void;
  onPay: () => void;
}) {
  const plan = choice ? PLANS[choice.code] : null;
  const p = choice?.preview;
  const ex = choice ? periodPricePaise(choice.code, choice.companies) : 0;
  const family = plan ? FAMILIES.find((f) => f.family === plan.family)?.label : "";
  return (
    <Modal
      open={Boolean(choice)}
      onOpenChange={(o) => !o && onClose()}
      title={plan ? `${p?.kind === "downgrade" ? "Switch" : p?.kind === "renewal" ? "Renew" : p?.kind === "upgrade" ? "Upgrade" : "Subscribe"} to ${plan.name}` : ""}
      description={plan ? (plan.perCompany ? `${family} · ${choice!.companies} client companies` : `${family} · ${plan.buyer}`) : undefined}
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
        <div className="space-y-5 text-[13.5px]">
          <dl className="rounded-2xl bg-surface-subtle p-4 space-y-2.5">
            <div className="flex justify-between gap-4">
              <dt className="text-fg-secondary">{plan!.name}, monthly</dt>
              <dd className="font-num tabular-nums text-fg">{formatInrExact(ex)}</dd>
            </div>
            {GST_REGISTERED ? (
              <div className="flex justify-between gap-4">
                <dt className="text-fg-secondary">GST at 18%</dt>
                <dd className="font-num tabular-nums text-fg">{formatInrExact(p.recurringPaise - ex)}</dd>
              </div>
            ) : (
              <div className="flex justify-between gap-4">
                <dt className="text-fg-secondary">GST</dt>
                <dd className="text-fg-muted">Not charged (we are not GST-registered yet)</dd>
              </div>
            )}
            <div className="flex justify-between gap-4 pt-2.5 border-t border-line">
              <dt className="text-fg font-medium">Each month</dt>
              <dd className="font-num tabular-nums text-fg font-semibold">{formatInrExact(p.recurringPaise)}</dd>
            </div>
          </dl>
          <dl className="space-y-2">
            <div className="flex justify-between gap-4">
              <dt className="text-fg-secondary">Due today</dt>
              <dd className="font-num tabular-nums text-fg font-medium">{formatInrExact(p.dueTodayPaise)}</dd>
            </div>
            {p.startsAt && (
              <div className="flex justify-between gap-4">
                <dt className="text-fg-secondary">First charge</dt>
                <dd className="text-fg">{date(p.startsAt)}</dd>
              </div>
            )}
            {p.creditPaise > 0 && (
              <div className="flex justify-between gap-4">
                <dt className="text-fg-secondary">Refund for unused days on your current plan</dt>
                <dd className="font-num tabular-nums text-pos">−{formatInrExact(p.creditPaise)}</dd>
              </div>
            )}
          </dl>
          <p className="text-fg-muted leading-relaxed text-[12.5px]">
            {p.kind === "upgrade" && "The new plan starts now. We cancel your current plan and refund its unused days to your original payment method within 5 to 7 working days, with a credit note."}
            {p.kind === "downgrade" && `The new plan starts on ${date(p.startsAt)}, when the month you've paid for ends. You authorise the payment method now and aren't charged until then.`}
            {p.kind === "renewal" && `This plan starts on ${date(p.startsAt)}, when your current one ends.`}
            {p.kind === "new" &&
              (p.startsAt
                ? `Your free trial carries on. You authorise UPI AutoPay or a card now, and the first charge is on ${date(p.startsAt)}.`
                : "You're charged now, then automatically every month until you cancel.")}{" "}
            Razorpay may place a small refundable authorisation. An invoice is emailed after each payment.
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
    <Modal open={open} onOpenChange={onOpenChange} title="Billing details" description="Printed on your invoices.">
      <form onSubmit={save} className="space-y-4">
        <Field label="Legal name">
          <Input required maxLength={200} value={form.legalName} onChange={set("legalName")} autoComplete="organization" />
        </Field>
        <Field label="GSTIN (optional)" hint={GST_REGISTERED ? "Add it to claim input tax credit. The state is taken from the GSTIN." : "Printed on your invoice. The state is taken from the GSTIN."}>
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
        {error && <p className="text-[13px] text-late">{error}</p>}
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
