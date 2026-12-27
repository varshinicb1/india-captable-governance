"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowRight,
  BadgeIndianRupee,
  CheckCircle2,
  CircleAlert,
  FileSignature,
  Landmark,
  PartyPopper,
  ShieldCheck,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { fineUnknown } from "@/lib/books/today";
import type { CompanyLetterhead } from "@/lib/ops/store";
import type { TodayActionCall, TodayCategory, TodayItem } from "@/lib/today/actions";
import { fmtMoney } from "@/lib/ops/templates";
import { fmtInrCompact } from "@/lib/format";
import { cn } from "@/components/ui/primitives";
import { TestModeLine } from "@/components/books/test-mode-line";
import { CompanySwitcher } from "./company-switcher";
import { WhichCapTable, type CapTableChoice } from "./which-cap-table";
import { OrbitMascot } from "@/components/brand/OrbitMascot";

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
  /** Capital side of money (from the cap table), not bookkeeping. */
  capital: { raisedInr: number; rounds: number; paidUpInr: number; authorisedInr: number; headroomPct: number; href: string };
  headcount: number;
  contractorCount: number;
  readiness: ReadinessCheck[];
  /** Null while someone still has to say which cap table belongs to this company. */
  capTableHref: string | null;
  areas: ComplianceAreaStat[];
  /** Cap tables this company could belong to, when its name doesn't settle it. */
  whichCapTable: CapTableChoice[];
  /** MyCA's figures for a linked company, as MyCA sent them. Null when books are off, not linked or can't open. */
  books: TodayBooks | null;
  /** Said in place of the GST dates while the books' own aren't here. */
  gstNote?: string | null;
}

export interface TodayBooks {
  slug: string;
  mode: string | null;
  finishSetup: boolean;
  bank: number | null;
  receivable: { total: number; count: number; overdueCount: number } | null;
  gst: { month: string; toPay: number; inputCredit: number } | null;
}

export interface ComplianceAreaStat {
  label: string;
  done: number;
  total: number;
  late: boolean;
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
  capital,
  headcount,
  contractorCount,
  readiness,
  capTableHref,
  areas,
  whichCapTable,
  books,
  gstNote = null,
}: ExecutiveDashboardProps) {
  const router = useRouter();
  const cur = activeCompany.currency;
  const q = `?company=${encodeURIComponent(activeCompany.id)}`;
  const [cleared, setCleared] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const firstName =
    userName
      .replace(/\(.*?\)/g, "")
      .trim()
      .split(/\s+/)
      .find((part) => part && !HONORIFICS.has(part.toLowerCase())) || "there";

  const open = useMemo(() => queue.filter((i) => !cleared.includes(i.id)), [queue, cleared]);
  const total = queue.length;
  const doneCount = total - open.length;
  const late = open.filter((i) => i.tone === "late");
  const fines = open.reduce((sum, i) => sum + i.fineSoFar, 0);
  const next30 = open.filter((i) => i.dueDate && i.tone !== "late").length;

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

  const gaps = readiness.filter((r) => !r.ok);
  const shown = open.slice(0, 6);

  const verdict =
    open.length === 0 && gstNote
      ? { tone: "due" as const, title: `Hello, ${firstName}`, line: "Nothing else needs you today." }
      : open.length === 0
      ? { tone: "ok" as const, title: `All clear, ${firstName}`, line: `${activeCompany.companyName} is fully compliant. Nothing needs you today.` }
      : late.length > 0
        ? {
            tone: "late" as const,
            title: `${late.length} overdue item${late.length === 1 ? " is" : "s are"} ${fines > 0 ? "adding fines every day" : "waiting on you"}`,
            line: `Clear ${late.length === 1 ? "it" : "them"} and ${activeCompany.companyName} is back on track. Everything else is on schedule.`,
          }
        : {
            tone: "due" as const,
            title: `You're on track, ${firstName}`,
            line: `${open.length} thing${open.length === 1 ? "" : "s"} coming up. Nothing is late.`,
          };

  return (
    <div className="page space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <CompanySwitcher companies={companies} activeCompany={activeCompany} />
        {books && <TestModeLine mode={books.mode} />}
        {total > 0 && (
          <div className="ml-auto flex w-full sm:w-auto items-center gap-3 text-[13px] font-medium text-fg-muted">
            <div className="h-1.5 flex-1 sm:w-40 rounded-full bg-surface-subtle overflow-hidden" aria-hidden>
              <div className="h-full rounded-full bg-fg transition-[width] duration-500" style={{ width: `${Math.round((doneCount / total) * 100)}%` }} />
            </div>
            <span className="tabular-nums">{doneCount} of {total} cleared</span>
          </div>
        )}
      </div>

      {/* 1. The verdict: am I okay? Read first, top-left. */}
      <section className="surface-card p-5 sm:px-6 flex flex-col sm:flex-row sm:items-center gap-4">
        {/* Dhaagu reads the verdict with you: panic when fines are running, pointing when things are due, cheering when clear. */}
        <OrbitMascot
          look={verdict.tone === "late" ? "panic" : verdict.tone === "due" ? "point" : "celebrate"}
          size={76}
          className="-my-2 self-start sm:self-center"
          ariaLabel={verdict.tone === "late" ? "Dhaagu worried about fines" : verdict.tone === "due" ? "Dhaagu pointing at what is due" : "Dhaagu cheering"}
        />
        <div className="min-w-0 flex-1">
          <h1 className="text-[20px] sm:text-[22px] font-semibold tracking-[-0.03em] text-fg leading-tight">{verdict.title}</h1>
          <p className="mt-1 text-[14px] text-fg-secondary">{verdict.line}</p>
        </div>
        <dl className="flex gap-8 sm:text-right">
          {!fineUnknown(open) && (
            <div>
              <dt className="text-[12px] font-semibold text-fg-muted">Fines so far</dt>
              <dd className={cn("mt-1 text-[20px] font-semibold font-num", fines > 0 ? "text-late" : "text-fg")}>{fmtMoney(fines, cur)}</dd>
            </div>
          )}
          <div>
            <dt className="text-[12px] font-semibold text-fg-muted">{books?.bank != null ? "In the bank" : "Next 30 days"}</dt>
            <dd className="mt-1 text-[20px] font-semibold font-num text-fg">{books?.bank != null ? fmtMoney(books.bank, "INR") : `${next30} due`}</dd>
          </div>
        </dl>
      </section>

      {whichCapTable.length > 0 && <WhichCapTable companyId={activeCompany.id} companyName={activeCompany.companyName} options={whichCapTable} />}

      {books?.finishSetup && (
        <section className="surface-card p-5 sm:px-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="section-title">Finish setting up books</h2>
            <p className="mt-1 text-sm text-fg-muted">Until then, the GST, TDS and PF dates below are Stakethread&apos;s own.</p>
          </div>
          <Link href={`/books/${books.slug}/connect`} className="btn btn-secondary shrink-0">Finish setup</Link>
        </section>
      )}

      {/* New company with no cap table yet: the product starts here, so say so before anything else. */}
      {capTableHref === "/onboarding" && (
        <section className="surface-card rounded-2xl p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="section-title text-fg">Set up your cap table</h2>
            <p className="text-sm text-fg-muted mt-1">
              Add your CIN and founders, or import the Excel you already have. Registers, filings and your company kit follow from it.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <Link href="/onboarding" className="btn btn-primary">Set up company</Link>
            <Link href="/import" className="text-sm font-medium text-fg underline underline-offset-4">Import Excel</Link>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-4 items-stretch">
        {/* 2. Do next: one button per row, sorted by what waiting costs */}
        <section className="surface-card overflow-hidden min-w-0">
          <header className="flex items-center justify-between px-5 sm:px-6 h-14 border-b border-line">
            <h2 className="text-[14px] font-semibold text-fg">Do next</h2>
            <span className="text-[12px] text-fg-muted">Sorted by cost of waiting</span>
          </header>
          {gstNote && <p role="status" className="border-b border-line px-5 py-3 text-[13px] text-fg-secondary sm:px-6">{gstNote}</p>}
          {shown.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <PartyPopper className="mx-auto h-7 w-7 text-pos" />
              <p className="mt-3 text-[15px] font-semibold text-fg">Nothing to do</p>
              <p className="mt-1 text-[13px] text-fg-muted">New items show up here the moment they need you.</p>
            </div>
          ) : (
            <ul>
              {shown.map((item, idx) => {
                const Icon = item.tone === "late" ? CircleAlert : CATEGORY[item.category].icon;
                return (
                  <li
                    key={item.id}
                    className={cn(
                      "grid grid-cols-[36px_minmax(0,1fr)_auto] sm:grid-cols-[36px_minmax(0,1fr)_150px_120px] items-center gap-x-3 gap-y-2 px-5 sm:px-6 py-3.5 border-b border-line last:border-b-0",
                      idx === 0 && item.tone === "late" && "bg-[linear-gradient(90deg,var(--late-soft),transparent_55%)]",
                    )}
                  >
                    <span
                      className={cn(
                        "h-9 w-9 rounded-[12px] grid place-items-center shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]",
                        item.tone === "late" ? "bg-late-soft text-late" : item.tone === "due" ? "bg-due-soft text-due" : "bg-surface-subtle text-fg-secondary",
                      )}
                    >
                      <Icon className="h-[17px] w-[17px]" />
                    </span>
                    <div className="min-w-0">
                      <Link href={item.href} className="block break-words text-[14px] font-semibold text-fg hover:underline underline-offset-2">
                        {item.title}
                      </Link>
                      <p className="break-words text-[12.5px] text-fg-muted">
                        {item.amount != null && <span className="font-num">{fmtMoney(item.amount, cur)} · </span>}
                        {item.detail}
                      </p>
                    </div>
                    <div className="hidden sm:block">
                      <p className={cn("text-[12.5px] font-semibold", item.tone === "late" ? "text-late" : item.tone === "due" ? "text-due" : "text-fg-muted")}>
                        {item.when}
                      </p>
                      {item.tone === "late" && item.costNote && (
                        <p className="truncate text-[11.5px] text-late/80" title={item.costNote}>
                          {item.fineSoFar > 0 ? `${fmtMoney(item.fineSoFar, cur)} so far` : item.costNote}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={busy === item.id}
                      onClick={() => act(item)}
                      className={cn("btn btn-sm justify-self-end px-3 sm:w-[112px]", idx === 0 ? "btn-go" : "btn-secondary")}
                    >
                      {busy === item.id ? "Saving…" : item.cta}
                    </button>
                    <p className={cn("sm:hidden col-start-2 col-span-2 -mt-1 text-[12px] font-semibold", item.tone === "late" ? "text-late" : item.tone === "due" ? "text-due" : "text-fg-muted")}>
                      {item.when}
                      {item.fineSoFar > 0 && ` · ${fmtMoney(item.fineSoFar, cur)} in fines`}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
          {open.length > shown.length && (
            <div className="px-6 py-3 border-t border-line text-[13px]">
              <Link href={`/calendar${q}`} className="font-semibold text-fg hover:underline">
                See all {open.length} <ArrowRight className="inline h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </section>

        <div className="grid gap-4 content-start">
          {/* 3. Time as position: what lands when */}
          <section className="surface-card">
            <header className="flex items-center justify-between px-5 h-14 border-b border-line">
              <h2 className="text-[14px] font-semibold text-fg">Next 30 days</h2>
              <Link href={`/calendar${q}`} className="text-[12px] font-medium text-fg-muted hover:text-fg">Calendar</Link>
            </header>
            <Timeline items={open} />
          </section>

          {/* 4. Progress as length: done per area */}
          <section className="surface-card">
            <header className="flex items-center justify-between px-5 h-14 border-b border-line">
              <h2 className="text-[14px] font-semibold text-fg">Compliance by area</h2>
              <span className="text-[12px] text-fg-muted">Filed this year</span>
            </header>
            <ul className="px-5 py-3 space-y-3">
              {areas.length === 0 && <li className="text-[13px] text-fg-muted py-2">No statutory deadlines yet.</li>}
              {areas.map((a) => {
                const pct = a.total ? Math.round((a.done / a.total) * 100) : 0;
                return (
                  <li key={a.label} className="grid grid-cols-[88px_minmax(0,1fr)_44px] items-center gap-3 text-[13px]">
                    <span className="text-fg-secondary">{a.label}</span>
                    <span className="h-2 rounded-full bg-surface-subtle overflow-hidden">
                      <span
                        className={cn("block h-full rounded-full", a.late ? "bg-late" : pct === 100 ? "bg-pos" : "bg-due")}
                        style={{ width: `${Math.max(pct, 4)}%` }}
                      />
                    </span>
                    <span className="text-right font-num text-fg">{a.done}/{a.total}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>

      {/* 5. The numbers, each with context */}
      <div className={cn("grid grid-cols-2 gap-3 sm:gap-4", books?.receivable && books.gst ? "xl:grid-cols-3" : "xl:grid-cols-4")}>
        {books?.receivable && (
          <Stat label="Customers owe you" value={fmtMoney(books.receivable.total, "INR")} href={`/books/${books.slug}`}>
            {books.receivable.count} invoice{books.receivable.count === 1 ? "" : "s"}
            {books.receivable.overdueCount > 0 && <span className="font-semibold text-late">, {books.receivable.overdueCount} late</span>}
          </Stat>
        )}
        {books?.gst && (
          <Stat label={`GST to pay for ${books.gst.month}`} value={fmtMoney(books.gst.toPay, "INR")} href={`/books/${books.slug}/gst`}>
            After {fmtMoney(books.gst.inputCredit, "INR")} of input credit
          </Stat>
        )}
        <Stat label="Raised to date" value={fmtInrCompact(capital.raisedInr)} href={capital.href}>
          {capital.rounds} round{capital.rounds === 1 ? "" : "s"} on the cap table
        </Stat>
        <Stat label="Paid-up share capital" value={fmtInrCompact(capital.paidUpInr)} href={capital.href}>
          {capital.authorisedInr > 0 ? (
            <>
              <span className="block h-1.5 rounded-full bg-surface-subtle overflow-hidden mt-3" aria-hidden>
                <span className="block h-full bg-fg rounded-full" style={{ width: `${Math.min(100, Math.max(2, 100 - capital.headroomPct))}%` }} />
              </span>
              <span className={capital.headroomPct < 10 ? "mt-2 block font-semibold text-due" : "mt-2 block"}>
                {capital.headroomPct}% of {fmtInrCompact(capital.authorisedInr)} authorised left
              </span>
            </>
          ) : (
            <span className="mt-2 block">Add your authorised capital to see headroom</span>
          )}
        </Stat>
        <Stat label="Team" value={`${headcount} ${headcount === 1 ? "person" : "people"}`} href={`/hr${q}`}>
          {contractorCount} contractor{contractorCount === 1 ? "" : "s"}
        </Stat>
        <Stat label="Investor-ready" value={`${readiness.length - gaps.length} / ${readiness.length}`} href={gaps[0]?.href ?? capTableHref ?? "/onboarding"}>
          {gaps.length === 0 ? (
            <span className="font-semibold text-pos">Ready for diligence</span>
          ) : (
            <span>
              <span className="font-semibold text-due">{gaps.length} to fix</span> · {gaps[0]?.label}
            </span>
          )}
        </Stat>
      </div>

      <p className="flex items-center gap-1.5 text-[12px] text-fg-muted">
        <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
        <span>
          Every action you take here is logged in the{" "}
          <Link href={`/audit${q}`} className="underline underline-offset-2 hover:text-fg">audit trail</Link>.
        </span>
      </p>
    </div>
  );
}

function Stat({ label, value, href, children }: { label: string; value: string; href: string; children: ReactNode }) {
  return (
    <Link href={href} className="surface-card block p-4 sm:p-5 transition-transform duration-150 hover:-translate-y-0.5">
      <p className="text-[12px] font-semibold text-fg-muted">{label}</p>
      <p className="mt-1.5 text-[19px] sm:text-[24px] font-semibold tracking-[-0.03em] text-fg font-num">{value}</p>
      <div className="mt-1 text-[12.5px] text-fg-secondary">{children}</div>
    </Link>
  );
}

const DAY_MS = 86_400_000;

function Timeline({ items }: { items: TodayItem[] }) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = today.getTime() - 5 * DAY_MS;
  const span = 35 * DAY_MS;
  const pins = items
    .filter((i) => i.dueDate)
    .map((i) => {
      const t = new Date(`${i.dueDate}T00:00:00`).getTime();
      return { item: i, x: Math.min(Math.max((t - start) / span, 0.01), 0.99) };
    });
  const todayX = (today.getTime() - start) / span;
  const ticks = [0, 7, 14, 21, 30].map((d) => {
    const t = today.getTime() + d * DAY_MS;
    return { x: (t - start) / span, label: d === 0 ? "Today" : new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) };
  });
  return (
    <div className="px-5 pt-5 pb-4">
      <div className="relative h-10">
        <div className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-line-strong" />
        <div className="absolute top-0 bottom-0 w-0.5 rounded-full bg-fg" style={{ left: `${todayX * 100}%` }} />
        {pins.map(({ item, x }) => (
          <span
            key={item.id}
            title={`${item.title} · ${item.when}`}
            className={cn(
              "absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-[3px] ring-surface-solid shadow-sm",
              item.tone === "late" ? "bg-late" : item.tone === "due" ? "bg-due" : "bg-fg-muted",
            )}
            style={{ left: `${x * 100}%` }}
          />
        ))}
      </div>
      <div className="relative mt-2 h-4 text-[11px] text-fg-muted font-num">
        {ticks.map((t) => (
          <span key={t.label} className={cn("absolute whitespace-nowrap", t.x > 0.95 ? "-translate-x-full" : "-translate-x-1/2")} style={{ left: `${t.x * 100}%` }}>
            {t.label}
          </span>
        ))}
      </div>
    </div>
  );
}
