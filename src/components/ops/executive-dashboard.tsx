"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { BadgeIndianRupee, CheckCircle2, CircleAlert, FileSignature, Landmark, PartyPopper, Wrench, type LucideIcon } from "lucide-react";
import { fineUnknown } from "@/lib/books/today";
import type { CompanyLetterhead } from "@/lib/ops/store";
import type { TodayCategory, TodayItem, TodayTone } from "@/lib/today/actions";
import { todayVerdict } from "@/lib/today/verdict";
import { fmtMoney } from "@/lib/ops/templates";
import { cn } from "@/components/ui/primitives";
import { GstTab } from "@/components/books/gst-tab";
import { CompanySwitcher } from "./company-switcher";
import { WhichCapTable, type CapTableChoice } from "./which-cap-table";
import { OrbitMascot } from "@/components/brand/OrbitMascot";

/**
 * Today: what needs doing, and nothing else. Dates live in Deadlines, money in Books and share capital on the cap
 * table, so none of those figures are repeated here.
 */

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
  readiness: ReadinessCheck[];
  /** Null while someone still has to say which cap table belongs to this company. */
  capTableHref: string | null;
  /** Cap tables this company could belong to, when its name doesn't settle it. */
  whichCapTable: CapTableChoice[];
  /** Null when books are off, not linked or can't open. */
  books: TodayBooks | null;
  /** What waits in the books. It loads on its own and may show nothing. */
  needsYou?: ReactNode;
  /** Said in place of the GST dates while the books' own aren't here. */
  gstNote?: string | null;
}

export interface TodayBooks {
  slug: string;
  registered: boolean;
  finishSetup: boolean;
}

const ICON: Record<TodayCategory, LucideIcon> = { pay: Landmark, collect: BadgeIndianRupee, approve: CheckCircle2, sign: FileSignature, fix: Wrench };
const TEXT: Record<TodayTone, string> = { late: "text-late", due: "text-due", info: "text-fg-muted" };
const SPOT: Record<TodayTone, string> = { late: "bg-late-soft text-late", due: "bg-due-soft text-due", info: "bg-surface-subtle text-fg-secondary" };
const FIRST_ROWS = 6;

const HONORIFICS = new Set(["cs", "ca", "cpa", "dr", "dr.", "mr", "mr.", "ms", "ms.", "mrs", "mrs.", "adv", "adv."]);

function Row({ item, currency }: { item: TodayItem; currency: string }) {
  const Icon = item.tone === "late" ? CircleAlert : ICON[item.category];
  const cost = item.tone === "late" && (item.fineSoFar > 0 ? `${fmtMoney(item.fineSoFar, currency)} in fines so far` : item.costNote);
  return (
    <li className="flex items-center gap-3 border-t border-line px-5 py-3.5 first:border-t-0 sm:px-6">
      <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-[12px]", SPOT[item.tone])}>
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="break-words text-[15px] font-semibold text-fg">{item.title}</p>
        <p className="break-words text-[13px] text-fg-muted">
          <span className={cn("font-semibold", TEXT[item.tone])}>{item.when}</span> · {item.detail}
          {cost && <span className="block text-late">{cost}</span>}
        </p>
      </div>
      <Link href={item.href} aria-label={`Review: ${item.title}`} className="btn btn-secondary shrink-0">Review</Link>
    </li>
  );
}

export function ExecutiveDashboard({ userName, activeCompany, companies, queue, readiness, capTableHref, whichCapTable, books, gstNote = null, needsYou }: ExecutiveDashboardProps) {
  const firstName =
    userName
      .replace(/\(.*?\)/g, "")
      .trim()
      .split(/\s+/)
      .find((part) => part && !HONORIFICS.has(part.toLowerCase())) || "there";
  const verdict = todayVerdict({ firstName, items: queue, gstNote });
  const fines = fineUnknown(queue) ? 0 : queue.reduce((sum, i) => sum + i.fineSoFar, 0);
  const gaps = readiness.filter((r) => !r.ok);
  const later = queue.slice(FIRST_ROWS);

  return (
    <div className="page space-y-4">
      {books && <GstTab slug={books.slug} registered={books.registered} />}
      <CompanySwitcher companies={companies} activeCompany={activeCompany} />

      <section className="surface-card flex items-center gap-4 p-5 sm:px-6">
        {/* Dhaagu reads the verdict with you: worried when something is late, pointing at what is due, cheering when clear. */}
        <OrbitMascot
          look={verdict.tone === "late" ? "panic" : verdict.tone === "due" ? "point" : "celebrate"}
          size={76}
          className="-my-2 shrink-0"
          ariaLabel={verdict.tone === "late" ? "Dhaagu worried about what is late" : verdict.tone === "due" ? "Dhaagu pointing at what is due" : "Dhaagu cheering"}
        />
        <div className="min-w-0 flex-1">
          <h1 className="text-[20px] sm:text-[22px] font-semibold tracking-[-0.03em] text-fg leading-tight">{verdict.title}</h1>
          <p className="mt-1 text-[14px] text-fg-secondary">
            {verdict.line}
            {fines > 0 && <span className="font-medium text-late"> Fines so far: {fmtMoney(fines, activeCompany.currency)}.</span>}
          </p>
        </div>
      </section>

      {whichCapTable.length > 0 && <WhichCapTable companyId={activeCompany.id} companyName={activeCompany.companyName} options={whichCapTable} />}

      {books?.finishSetup && (
        <section className="surface-card p-5 sm:px-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="section-title">Finish setting up Books</h2>
            <p className="mt-1 text-sm text-fg-muted">Until then, the GST, TDS and PF dates below are Stakethread&apos;s own.</p>
          </div>
          <Link href={`/books/${books.slug}/connect`} className="btn btn-secondary shrink-0">Finish setup</Link>
        </section>
      )}

      {needsYou}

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

      <div className={cn("grid items-start gap-4", gaps.length > 0 && "xl:grid-cols-[minmax(0,1fr)_360px]")}>
        <section className="surface-card min-w-0 overflow-hidden">
          <h2 className="section-title border-b border-line px-5 py-4 sm:px-6">Do next</h2>
          {gstNote && <p role="status" className="border-b border-line px-5 py-3 text-[13px] text-fg-secondary sm:px-6">{gstNote}</p>}
          {queue.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <PartyPopper className="mx-auto h-5 w-5 text-pos" aria-hidden />
              <p className="mt-3 text-[15px] font-semibold text-fg">{gstNote ? "Nothing else to do" : "Nothing to do"}</p>
              <p className="mt-1 text-[13px] text-fg-muted">New items show up here the moment they need you.</p>
            </div>
          ) : (
            <ul>{queue.slice(0, FIRST_ROWS).map((item) => <Row key={item.id} item={item} currency={activeCompany.currency} />)}</ul>
          )}
          {later.length > 0 && (
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center border-t border-line px-5 text-[14px] font-medium text-fg underline underline-offset-4 sm:px-6">
                {later.length} more
              </summary>
              <ul>{later.map((item) => <Row key={item.id} item={item} currency={activeCompany.currency} />)}</ul>
            </details>
          )}
        </section>

        {gaps.length > 0 && (
          <section className="surface-card p-5 sm:p-6">
            <h2 className="section-title">Investor-ready: {readiness.length - gaps.length} of {readiness.length}</h2>
            <p className="mt-1 text-[13px] text-fg-muted">An investor&apos;s lawyer asks for these first.</p>
            <ul className="mt-3">
              {gaps.map((g) => (
                <li key={g.label} className="border-t border-line first:border-t-0">
                  <Link href={g.href} className="flex min-h-11 items-center py-2 text-[14px] text-fg underline decoration-line-strong underline-offset-4 hover:decoration-current">{g.label}</Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
