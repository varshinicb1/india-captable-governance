"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowRight,
  BadgeIndianRupee,
  CheckCircle2,
  CircleAlert,
  FileSignature,
  FileText,
  Landmark,
  PartyPopper,
  PieChart,
  ReceiptText,
  UserPlus,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { CompanyLetterhead } from "@/lib/ops/store";
import type { TodayActionCall, TodayCategory, TodayItem } from "@/lib/today/actions";
import { fmtMoney } from "@/lib/ops/templates";
import { cn } from "@/components/ui/primitives";
import { CompanySwitcher } from "./company-switcher";

export interface ReadinessCheck {
  label: string;
  ok: boolean;
  href: string;
}

interface ExecutiveDashboardProps {
  userName: string;
  activeCompany: CompanyLetterhead;
  companies: CompanyLetterhead[];
  queue: TodayItem[];
  netProfit: number;
  totalPayIn: number;
  totalPayOut: number;
  openAr: number;
  unpaidInvoices: number;
  overdueInvoices: number;
  monthlyPayroll: number;
  headcount: number;
  contractorCount: number;
  readiness: ReadinessCheck[];
  capTableHref: string;
}

const CATEGORY: Record<TodayCategory, { icon: LucideIcon; tone: string; label: string }> = {
  pay: { icon: Landmark, tone: "bg-brand-soft text-brand", label: "File" },
  collect: { icon: BadgeIndianRupee, tone: "bg-pos-soft text-pos", label: "Collect" },
  approve: { icon: CheckCircle2, tone: "bg-chart-4/10 text-chart-4", label: "Approve" },
  sign: { icon: FileSignature, tone: "bg-chart-3/12 text-chart-3", label: "Sign" },
  fix: { icon: Wrench, tone: "bg-chart-2/10 text-chart-2", label: "Fix" },
};

const TONE_PILL: Record<TodayItem["tone"], string> = {
  late: "bg-late-soft text-late",
  due: "bg-due-soft text-due",
  info: "bg-surface-subtle text-fg-secondary",
};

const HONORIFICS = new Set(["cs", "ca", "cpa", "dr", "dr.", "mr", "mr.", "ms", "ms.", "mrs", "mrs.", "adv", "adv."]);

async function runCall(call: TodayActionCall): Promise<void> {
  const send = async (url: string, body: unknown) => {
    const res = await fetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || "That didn't go through. Try again.");
    }
  };
  switch (call.kind) {
    case "file-deadline":
      return send("/api/ops/calendar", { id: call.id, status: "filed" });
    case "mark-invoice-paid":
      return send("/api/ops/invoices", { invoiceId: call.invoiceId });
    case "settle-commission":
      return send("/api/ops/finance", { txId: call.txId });
    case "sign-document":
      return send("/api/ops/documents", { id: call.id, status: "signed" });
    case "sign-minutes":
      return send("/api/ops/boardroom", { id: call.id, status: "minutes_signed" });
    case "open":
      return;
  }
}

const DONE_TOAST: Record<TodayActionCall["kind"], string> = {
  "file-deadline": "Marked as filed",
  "mark-invoice-paid": "Marked paid and added to your ledger",
  "settle-commission": "Commission settled",
  "sign-document": "Signed and saved to the vault",
  "sign-minutes": "Minutes signed",
  open: "",
};

export function ExecutiveDashboard({
  userName,
  activeCompany,
  companies,
  queue,
  netProfit,
  totalPayIn,
  totalPayOut,
  openAr,
  unpaidInvoices,
  overdueInvoices,
  monthlyPayroll,
  headcount,
  contractorCount,
  readiness,
  capTableHref,
}: ExecutiveDashboardProps) {
  const router = useRouter();
  const cur = activeCompany.currency;
  const q = `?company=${encodeURIComponent(activeCompany.id)}`;
  const [cleared, setCleared] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<TodayCategory | "all">("all");

  const firstName =
    userName
      .replace(/\(.*?\)/g, "")
      .trim()
      .split(/\s+/)
      .find((part) => part && !HONORIFICS.has(part.toLowerCase())) || "there";

  const open = useMemo(() => queue.filter((i) => !cleared.includes(i.id)), [queue, cleared]);
  const [hero, ...rest] = open;
  const visible = filter === "all" ? rest : rest.filter((i) => i.category === filter);
  const total = queue.length;
  const doneCount = total - open.length;
  const counts = rest.reduce<Record<string, number>>((acc, i) => {
    acc[i.category] = (acc[i.category] ?? 0) + 1;
    return acc;
  }, {});

  const act = async (item: TodayItem) => {
    if (item.call.kind === "open") {
      router.push(item.call.href);
      return;
    }
    setBusy(item.id);
    try {
      await runCall(item.call);
      setCleared((c) => [...c, item.id]);
      toast.success(DONE_TOAST[item.call.kind], {
        action: { label: "View", onClick: () => router.push(item.href) },
      });
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  };

  const later = (item: TodayItem) => setCleared((c) => [...c, item.id]);

  const readyScore = readiness.length ? Math.round((readiness.filter((r) => r.ok).length / readiness.length) * 100) : 100;
  const gaps = readiness.filter((r) => !r.ok);
  const flow = Math.max(totalPayIn + totalPayOut, 1);

  const quick: { label: string; hint: string; href: string; icon: LucideIcon; tone: string }[] = [
    { label: "Issue invoice", hint: "GST filled for you", href: `/invoices${q}`, icon: ReceiptText, tone: "bg-pos-soft text-pos" },
    { label: "Add a hire", hint: "Offer + ESOP together", href: `/hr${q}`, icon: UserPlus, tone: "bg-chart-2/10 text-chart-2" },
    { label: "Model a round", hint: "See dilution live", href: `${capTableHref}?tab=round`, icon: PieChart, tone: "bg-chart-3/12 text-chart-3" },
    { label: "Draft a document", hint: "On your letterhead", href: `/studio${q}`, icon: FileText, tone: "bg-due-soft text-due" },
  ];

  return (
    <div className="page space-y-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <CompanySwitcher companies={companies} activeCompany={activeCompany} />
        {total > 0 && (
          <div className="ml-auto flex w-full sm:w-auto items-center gap-3 text-[13px] font-semibold text-fg-secondary">
            <div className="h-2 flex-1 sm:w-44 rounded-full bg-surface-subtle overflow-hidden" aria-hidden>
              <div
                className="h-full rounded-full bg-brand transition-[width] duration-500"
                style={{ width: `${Math.round((doneCount / total) * 100)}%` }}
              />
            </div>
            <span className="tabular-nums">
              {doneCount} of {total} cleared
            </span>
          </div>
        )}
      </div>

      <h1 className="text-[30px] sm:text-[40px] font-semibold tracking-[-0.045em] text-fg leading-[1.05]">
        {open.length === 0
          ? `All clear, ${firstName}`
          : `${open.length} thing${open.length === 1 ? "" : "s"} to clear, ${firstName}`}
      </h1>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-5">
        <div className="space-y-5 min-w-0">
          {hero ? (
            <section className="surface-card relative overflow-hidden !rounded-[28px] p-5 sm:p-7 flex flex-wrap items-center gap-x-6 gap-y-4">
              {/* Soft light behind the one thing to do first */}
              <div
                aria-hidden
                className="pointer-events-none absolute -left-24 -top-32 h-80 w-80 rounded-full blur-2xl"
                style={{ background: "radial-gradient(circle, var(--aurora-1), transparent 70%)" }}
              />
              <div
                aria-hidden
                className="pointer-events-none absolute right-0 -bottom-40 h-80 w-96 rounded-full blur-2xl"
                style={{ background: "radial-gradient(circle, var(--aurora-3), transparent 70%)" }}
              />
              <div className="relative min-w-0 flex-1 basis-72">
                <p className="flex items-center gap-2 text-[12.5px] font-medium text-fg-muted">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full rounded-full bg-brand opacity-60 motion-safe:animate-ping" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-brand" />
                  </span>
                  Ready for you · <span className={hero.tone === "late" ? "text-late" : "text-fg-secondary"}>{hero.when}</span>
                </p>
                <h2 className="mt-2 text-[24px] sm:text-[30px] font-semibold tracking-[-0.035em] leading-[1.1] text-fg">{hero.title}</h2>
                <p className="mt-1 text-[14px] text-fg-muted truncate">{hero.detail}</p>
              </div>
              {hero.amount !== null && (
                <p className="relative text-[30px] font-semibold tracking-[-0.04em] font-num text-fg">{fmtMoney(hero.amount, cur)}</p>
              )}
              <div className="relative flex w-full sm:w-auto items-center gap-2">
                <button
                  type="button"
                  onClick={() => act(hero)}
                  disabled={busy === hero.id}
                  className="btn btn-go h-12 px-7 text-[15px] flex-1 sm:flex-none"
                >
                  {busy === hero.id ? "Working…" : hero.cta}
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => later(hero)} className="btn h-12 px-4 text-fg-muted hover:text-fg hover:bg-surface-subtle">
                  Later
                </button>
              </div>
            </section>
          ) : (
            <section className="rounded-[22px] border border-line bg-surface p-8 text-center">
              <PartyPopper className="mx-auto h-8 w-8 text-brand" />
              <p className="mt-2 text-[17px] font-semibold tracking-[-0.02em]">Nothing needs you right now</p>
              <p className="text-sm text-fg-muted">New deadlines, invoices and approvals land here.</p>
            </section>
          )}

          {rest.length > 0 && (
            <section className="surface-card overflow-hidden">
              <div className="flex flex-wrap items-center gap-3 px-4 sm:px-5 pt-4 pb-3">
                <h2 className="text-[16px] font-semibold tracking-[-0.02em]">Up next</h2>
                <div className="ml-auto flex gap-0.5 rounded-full bg-surface-subtle p-1 overflow-x-auto max-w-full [scrollbar-width:none]">
                  {(["all", "pay", "collect", "approve", "sign", "fix"] as const)
                    .filter((k) => k === "all" || counts[k])
                    .map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setFilter(k)}
                        className={cn(
                          "shrink-0 rounded-full px-3 py-1 text-[12.5px] font-medium cursor-pointer",
                          filter === k ? "bg-surface-solid text-fg shadow-sm" : "text-fg-muted hover:text-fg",
                        )}
                      >
                        {k === "all" ? "All" : CATEGORY[k].label} {k === "all" ? rest.length : counts[k]}
                      </button>
                    ))}
                </div>
              </div>
              <ul>
                {visible.map((item) => {
                  const C = CATEGORY[item.category];
                  return (
                    <li key={item.id} className="border-t border-line px-4 sm:px-5 py-3 flex flex-wrap sm:flex-nowrap items-center gap-x-3.5 gap-y-2.5">
                      <span className={cn("h-10 w-10 shrink-0 rounded-full grid place-items-center", C.tone)}>
                        <C.icon className="h-5 w-5" />
                      </span>
                      <Link href={item.href} className="min-w-0 flex-1 group">
                        <p className="text-[14.5px] font-semibold tracking-[-0.015em] text-fg truncate group-hover:underline">{item.title}</p>
                        <p className="mt-0.5 flex items-center gap-2 text-[12.5px] text-fg-muted min-w-0">
                          <span className={cn("shrink-0 rounded-full px-2 py-px text-[11.5px] font-bold", TONE_PILL[item.tone])}>{item.when}</span>
                          <span className="truncate">{item.detail}</span>
                        </p>
                      </Link>
                      {item.amount !== null && (
                        <p className="text-[15px] font-semibold font-num text-fg shrink-0">{fmtMoney(item.amount, cur)}</p>
                      )}
                      <div className="flex w-full sm:w-auto items-center gap-1.5 pl-[54px] sm:pl-0">
                        <button
                          type="button"
                          onClick={() => act(item)}
                          disabled={busy === item.id}
                          className="btn btn-secondary btn-sm flex-1 sm:flex-none sm:min-w-[96px]"
                        >
                          {busy === item.id ? "Working…" : item.cta}
                        </button>
                        <button type="button" onClick={() => later(item)} className="btn btn-sm text-fg-muted hover:bg-surface-subtle">
                          Later
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {quick.map((a) => (
              <Link key={a.label} href={a.href} className="surface-card p-4 flex flex-col gap-2.5 hover:border-line-strong transition-colors">
                <span className={cn("h-10 w-10 rounded-full grid place-items-center", a.tone)}>
                  <a.icon className="h-5 w-5" />
                </span>
                <span>
                  <span className="block text-[14px] font-semibold text-fg">{a.label}</span>
                  <span className="block text-xs text-fg-muted">{a.hint}</span>
                </span>
              </Link>
            ))}
          </section>
        </div>

        {/* Glance column: numbers with context, each one a tap away from its detail */}
        <aside className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3 content-start">
          <Link href={`/finance${q}`} className="surface-card p-4 sm:p-5 block hover:border-line-strong transition-colors">
            <div className="flex items-center justify-between text-[12.5px] font-semibold text-fg-muted">
              Profit so far
              <span className={cn("rounded-full px-2 py-px text-[11.5px] font-bold", netProfit >= 0 ? "bg-pos-soft text-pos" : "bg-late-soft text-late")}>
                {netProfit >= 0 ? "In profit" : "Loss"}
              </span>
            </div>
            <p className="mt-1 text-[28px] font-semibold tracking-[-0.04em] font-num">{fmtMoney(netProfit, cur)}</p>
            <div className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
              <span className="bg-chart-1" style={{ width: `${(totalPayIn / flow) * 100}%` }} />
              <span className="bg-chart-3" style={{ width: `${(totalPayOut / flow) * 100}%` }} />
            </div>
            <div className="mt-2 flex justify-between text-[12px] font-semibold text-fg-secondary">
              <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-chart-1" />In {fmtMoney(totalPayIn, cur)}</span>
              <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-chart-3" />Out {fmtMoney(totalPayOut, cur)}</span>
            </div>
          </Link>

          <Link href={`/invoices${q}`} className="surface-card p-4 sm:p-5 block hover:border-line-strong transition-colors">
            <div className="flex items-center justify-between text-[12.5px] font-semibold text-fg-muted">
              Owed to you
              {overdueInvoices > 0 ? (
                <span className="rounded-full px-2 py-px text-[11.5px] font-bold bg-late-soft text-late">{overdueInvoices} late</span>
              ) : (
                <span className="rounded-full px-2 py-px text-[11.5px] font-bold bg-pos-soft text-pos">On time</span>
              )}
            </div>
            <p className="mt-1 text-[28px] font-semibold tracking-[-0.04em] font-num">{fmtMoney(openAr, cur)}</p>
            <p className="text-[12.5px] text-fg-muted">{unpaidInvoices} unpaid invoice{unpaidInvoices === 1 ? "" : "s"}</p>
          </Link>

          <Link href={`/hr${q}`} className="surface-card p-4 sm:p-5 block hover:border-line-strong transition-colors">
            <div className="text-[12.5px] font-semibold text-fg-muted">Payroll per month</div>
            <p className="mt-1 text-[28px] font-semibold tracking-[-0.04em] font-num">{fmtMoney(monthlyPayroll, cur)}</p>
            <p className="text-[12.5px] text-fg-muted">
              {headcount} people · {contractorCount} contractor{contractorCount === 1 ? "" : "s"}
            </p>
          </Link>

          <div className="surface-card p-4 sm:p-5">
            <div className="flex items-center justify-between text-[12.5px] font-semibold text-fg-muted">
              Investor-ready
              {gaps.length > 0 ? (
                <span className="rounded-full px-2 py-px text-[11.5px] font-bold bg-due-soft text-due">{gaps.length} gap{gaps.length === 1 ? "" : "s"}</span>
              ) : (
                <span className="rounded-full px-2 py-px text-[11.5px] font-bold bg-pos-soft text-pos">Ready</span>
              )}
            </div>
            <p className="mt-1 text-[28px] font-semibold tracking-[-0.04em] font-num">{readyScore}%</p>
            <div className="mt-2 h-2.5 rounded-full bg-surface-subtle overflow-hidden" aria-hidden>
              <div className="h-full rounded-full bg-brand" style={{ width: `${readyScore}%` }} />
            </div>
            <ul className="mt-3 space-y-1.5">
              {gaps.slice(0, 3).map((g) => (
                <li key={g.label} className="flex items-center gap-2 text-[12.5px] font-semibold text-fg-secondary">
                  <CircleAlert className="h-4 w-4 text-due shrink-0" />
                  <span className="truncate">{g.label}</span>
                  <Link href={g.href} className="ml-auto shrink-0 font-semibold text-brand hover:underline">
                    Fix →
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
