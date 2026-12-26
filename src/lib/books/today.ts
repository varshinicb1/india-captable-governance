import type { OpsComplianceItem } from "@/lib/ops/extended-store";
import { dueLabel, type TodayItem } from "@/lib/today/actions";
import type { BooksOverview } from "./client";

/**
 * Puts MyCA's dates on Today for a linked company. MyCA's date takes the place of ours for the same kind of
 * return, and only once MyCA actually sends that kind, so no date ever goes missing. ROC, FEMA, income tax and
 * advance tax dates are never touched. No tax is worked out here.
 */

export type TaxKind = "gstr1" | "gstr3b" | "gstr9" | "tds-pay" | "tds-return" | "pf-esi";

/** The kind of return a title of ours, or MyCA's `returnType`, is about. Null when it isn't GST, TDS or PF. */
export function taxKind(text: string): TaxKind | null {
  const t = text.toUpperCase().replace(/_/g, " ");
  if (/\bGSTR[- ]?1\b/.test(t)) return "gstr1";
  if (/\bGSTR[- ]?3B\b/.test(t)) return "gstr3b";
  if (/\bGSTR[- ]?9C?\b/.test(t)) return "gstr9";
  if (/\bADVANCE TAX\b/.test(t)) return null;
  if (/\b(24Q|26Q|27Q|FORM 1(38|40|44))\b/.test(t) || (/\bTDS\b/.test(t) && /\b(RETURNS?|STATEMENTS?)\b/.test(t))) return "tds-return";
  if (/\bTDS\b/.test(t)) return "tds-pay";
  if (/\b(PF|EPF|ESI|ESIC|ECR)\b/.test(t)) return "pf-esi";
  return null;
}

/**
 * Our dates, without those MyCA now covers. Dates from before the books were linked stay: MyCA leaves those rows
 * out, and an overdue return must not vanish from Today. One that MyCA does send for the same month shows once.
 */
export function withBooksDates(own: OpsComplianceItem[], books: BooksOverview, linkedOn: string | null): OpsComplianceItem[] {
  if (!books.setupComplete) return own;
  const covered = new Set(books.deadlines.map((d) => taxKind(d.returnType)));
  const sent = new Set(books.deadlines.map((d) => `${taxKind(d.returnType)}:${d.dueDate.slice(0, 7)}`));
  return own.filter((d) => {
    const kind = taxKind(d.title);
    if (!kind || !covered.has(kind)) return true;
    return !!linkedOn && d.dueDate < linkedOn && !sent.has(`${kind}:${d.dueDate.slice(0, 7)}`);
  });
}

const AREA: Record<TaxKind, string> = { gstr1: "GST", gstr3b: "GST", gstr9: "GST", "tds-pay": "TDS", "tds-return": "TDS", "pf-esi": "PF and ESI" };

/** "2026-12" -> "December". Anything else is shown the way MyCA wrote it. */
export function monthName(period: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return period;
  return new Date(`${period}-15T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", timeZone: "UTC" });
}

export function booksQueueItems(books: BooksOverview, slug: string, now = new Date()): TodayItem[] {
  if (!books.setupComplete) return [];
  return books.deadlines.flatMap((d) => {
    const label = dueLabel(d.dueDate, now);
    if (label.days > 30) return [];
    const kind = taxKind(d.returnType);
    const href = kind && AREA[kind] === "GST" ? `/books/${slug}/gst` : `/books/${slug}`;
    return [
      {
        id: `books:${d.returnType}:${d.period}`,
        category: "pay",
        title: `${d.returnLabel || d.returnType} for ${monthName(d.period)}`,
        detail: `${kind ? AREA[kind] : "Tax"}, from your books`,
        amount: kind === "gstr3b" && books.gst?.period === d.period ? books.gst.toPay : null,
        tone: label.tone,
        when: label.when,
        cta: "Review",
        call: { kind: "open", href },
        href,
        priority: label.days,
        dueDate: d.dueDate,
        costNote: null,
        fineSoFar: 0,
      } satisfies TodayItem,
    ];
  });
}

/** MyCA sends no late fee, and none is worked out here, so a total of fines would be wrong while one of its returns is late. */
export const fineUnknown = (items: TodayItem[]): boolean => items.some((i) => i.id.startsWith("books:") && i.dueDate !== null && i.tone === "late" && !i.when.startsWith("Due"));
