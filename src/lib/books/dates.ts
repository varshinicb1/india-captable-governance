import type { OpsComplianceItem } from "@/lib/ops/extended-store";
import { dueLabel } from "@/lib/today/actions";
import type { BooksOverview } from "./client";
import { plainReturn, plainTitle, taxKind } from "./returns";
import { AREA, booksHref, isGst, isSettled, withBooksDates } from "./today";

/**
 * Which dates a page may show. Our own GST dates assume a monthly filer, so they are right only for a company without
 * books. With books, GST dates come from the books or not at all: a wrong date is worse than a missing one.
 */
export type DateSource =
  | { state: "own" }
  | { state: "books"; books: BooksOverview; slug: string; linkedOn: string | null }
  | { state: "loading" | "down" | "consent" | "two_step" | "refused" | "no_role" };

export type CalendarRow = OpsComplianceItem & { href?: string };

const NOTES: Partial<Record<DateSource["state"], string>> = {
  loading: "GST dates are loading",
  down: "GST dates can't load right now",
  consent: "GST dates show here once you agree to open Books",
  two_step: "GST dates show here once you set up two-step sign-in",
  refused: "GST dates can't show: Books refused access",
  no_role: "GST dates are in Books, which your role can't open",
};
export const gstNoteFor = (state: DateSource["state"]): string | null => NOTES[state] ?? null;

/** Our own dates that may stand next to this source. */
export function ownDates(own: OpsComplianceItem[], source: DateSource): OpsComplianceItem[] {
  if (source.state === "own") return own;
  if (source.state === "books") return withBooksDates(own, source.books, source.linkedOn);
  return own.filter((d) => !isGst(taxKind(d.title)));
}

/** Every date for the Deadlines page: ours, with the books' in place of the ones they cover. */
export function showDates(own: OpsComplianceItem[], source: DateSource, now = new Date()): CalendarRow[] {
  const ours = ownDates(own, source).map((d) => ({ ...d, title: plainTitle(d.title) }));
  if (source.state !== "books" || !source.books.setupComplete) return ours;
  const theirs = source.books.deadlines
    .filter((d) => d.level.toLowerCase() !== "nothing_due")
    .map((d): CalendarRow => {
      const kind = taxKind(d.returnType);
      return {
        id: `books:${d.returnType}:${d.period}`,
        companyId: own[0]?.companyId ?? "",
        title: plainReturn(d),
        authority: kind ? AREA[kind] : "Tax",
        frequency: "From your books",
        dueDate: d.dueDate,
        penaltyRisk: "",
        status: isSettled(d) ? "filed" : dueLabel(d.dueDate, now).days <= 14 ? "due_soon" : "upcoming",
        href: booksHref(source.slug, kind),
      };
    });
  return [...ours, ...theirs].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}
