import type { OpsComplianceItem } from "@/lib/ops/extended-store";
import { dueLabel, type TodayItem } from "@/lib/today/actions";
import type { BooksDeadline, BooksOverview } from "./client";
import { plainReturn, taxKind, type TaxKind } from "./returns";

/**
 * Puts MyCA's dates on Today for a linked company. MyCA's date takes the place of ours for the same kind of
 * return, and only once MyCA actually sends that kind, so no date ever goes missing. ROC, FEMA, income tax and
 * advance tax dates are never touched. No tax is worked out here.
 */

/** MyCA also lists returns already filed and months with nothing to file. Those are neither due nor late. */
const SETTLED = new Set(["filed", "nothing_due"]);
export const isSettled = (d: BooksDeadline): boolean => SETTLED.has(d.level.toLowerCase());

/** MyCA's dates that still need doing, soonest first. */
export const openDates = (books: BooksOverview): BooksDeadline[] =>
  books.deadlines.filter((d) => !isSettled(d)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));

/**
 * Our dates, without those MyCA now covers. Dates from before the books were linked stay: MyCA leaves those rows
 * out, and an overdue return must not vanish from Today. One that MyCA does send for the same month shows once.
 *
 * Our calendar expects a monthly GST filer, which a GSTIN alone can't confirm. So a composition company (MyCA sends
 * CMP-08) loses our GSTR-1, GSTR-3B and GSTR-9 altogether, and one MyCA has without a GSTIN loses our GST dates from the
 * day it was linked. Its older ones stay, in case a registration was given up with returns still to file, except GSTR-9.
 */
export function withBooksDates(own: OpsComplianceItem[], books: BooksOverview, linkedOn: string | null): OpsComplianceItem[] {
  if (!books.setupComplete) return own;
  const covered = new Set(books.deadlines.map((d) => taxKind(d.returnType)));
  const sent = new Set(books.deadlines.map((d) => `${taxKind(d.returnType)}:${d.dueDate.slice(0, 7)}`));
  const composition = covered.has("cmp08");
  const unregistered = hasNoGst(books);
  return own.filter((d) => {
    const kind = taxKind(d.title);
    if (composition && (kind === "gstr1" || kind === "gstr3b" || kind === "gstr9")) return false;
    if (unregistered && isGst(kind)) return kind !== "gstr9" && !!linkedOn && d.dueDate < linkedOn;
    if (!kind || !covered.has(kind)) return true;
    return !!linkedOn && d.dueDate < linkedOn && !sent.has(`${kind}:${d.dueDate.slice(0, 7)}`);
  });
}

export const AREA: Record<TaxKind, string> = { gstr1: "GST", gstr3b: "GST", gstr4: "GST", gstr9: "GST", cmp08: "GST", pmt06: "GST", "tds-pay": "TDS", "tds-return": "TDS", "pf-esi": "PF and ESI" };

export const isGst = (kind: TaxKind | null): boolean => kind !== null && AREA[kind] === "GST";

/** The books say this company has no GST number. When they say nothing about it, that isn't known. */
export const hasNoGst = (books: BooksOverview): boolean => (books.gstin === null || books.gstin === "") && !books.deadlines.some((d) => isGst(taxKind(d.returnType)));

/** The page in Books that a date opens. */
export const booksHref = (slug: string, kind: TaxKind | null): string => (isGst(kind) ? `/books/${slug}/gst` : `/books/${slug}`);

export function booksQueueItems(books: BooksOverview, slug: string, now = new Date()): TodayItem[] {
  const late = books.receivable?.overdueCount ?? 0;
  const collect: TodayItem[] =
    late > 0
      ? [{
          id: "books:receivable",
          category: "collect",
          title: late === 1 ? "Collect a late invoice" : `Collect ${late} late invoices`,
          detail: "From your books",
          amount: null,
          tone: "late",
          when: "Late",
          href: `/books/${slug}`,
          priority: 0,
          dueDate: null,
          costNote: null,
          fineSoFar: 0,
        }]
      : [];
  if (!books.setupComplete) return collect;
  const returns = openDates(books).flatMap((d) => {
    const label = dueLabel(d.dueDate, now);
    if (label.days > 30) return [];
    const kind = taxKind(d.returnType);
    const href = booksHref(slug, kind);
    return [
      {
        id: `books:${d.returnType}:${d.period}`,
        category: "pay",
        title: plainReturn(d),
        detail: `${kind ? AREA[kind] : "Tax"}, from your books`,
        amount: null,
        tone: label.tone,
        when: label.when,
        href,
        priority: label.days,
        dueDate: d.dueDate,
        costNote: null,
        fineSoFar: 0,
      } satisfies TodayItem,
    ];
  });
  return [...collect, ...returns];
}

/** MyCA sends no late fee, and none is worked out here, so a total of fines would be wrong while one of its returns is late. */
export const fineUnknown = (items: TodayItem[]): boolean => items.some((i) => i.id.startsWith("books:") && i.dueDate !== null && i.tone === "late" && !i.when.startsWith("Due"));
