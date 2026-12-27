import type { BooksFailure, PassFor } from "./client";
import { askBooks, detailsOf, listOpenDrafts, readyBooks, type OpenDraft } from "./daily";
import { day } from "./format";
import { labelOf } from "./forms";

/**
 * What waits for a person in one company's books: drafts to check, things MyCA couldn't sort out, and reminders that
 * are due. Each row says who prepared it, from which paper, and where to check it. Only what is shown leaves the server.
 */
export interface NeedsRow {
  id: string;
  kind: "draft" | "exception" | "reminder";
  /** What it is, in a word or two. */
  what: string;
  title: string;
  who: string;
  source: string;
  note: string;
  /** Null when this person has nothing to do there. */
  href: string | null;
  cta: string;
}
export type NeedsYou =
  | { state: "consent" | "not_linked" | "busy" | "down" }
  | {
      state: "ready";
      rows: NeedsRow[];
      /** Reminders that aren't due yet. */
      later: NeedsRow[];
      /** Parts MyCA didn't answer for, so an empty list is never mistaken for "all done". */
      missing: string[];
      /** MyCA's mark for more drafts. */
      next: string | null;
    };

const stateOf = (f: BooksFailure): "consent" | "not_linked" | "busy" | "down" =>
  f.error === "CONSENT_REQUIRED" ? "consent" : f.error === "COMPANY_NOT_LINKED" ? "not_linked" : f.error === "BUSY" ? "busy" : "down";

export const preparedBy = (d: { preparedBy: string; byAgent: boolean }): string => `Prepared by ${d.preparedBy}${d.byAgent && d.preparedBy !== "an agent" ? ", an agent" : ""}`;
export const fromPaper = (sources: string[]): string => (sources.length > 0 ? `From ${sources.join(", ")}` : "No paper attached");

function draftRow(d: OpenDraft, slug: string): NeedsRow {
  const s = detailsOf(d);
  return { id: s.id, kind: "draft", what: labelOf(s.name), title: s.summary || labelOf(s.name), who: preparedBy(s), source: fromPaper(s.sources), note: s.note, href: `/books/${slug}/draft/${encodeURIComponent(s.id)}`, cta: "Review" };
}

export async function loadNeedsYou(who: PassFor, slug: string, after?: string): Promise<NeedsYou> {
  const shut = await readyBooks(who);
  if (shut) return { state: stateOf(shut) };
  const [drafts, exceptions, reminders] = await Promise.all([
    listOpenDrafts(who, { cursor: after }),
    askBooks(who, "needs-you", "exceptions", { scope: "client" }),
    askBooks(who, "needs-you", "list_reminders"),
  ]);
  if (!drafts.ok && !exceptions.ok && !reminders.ok) return { state: stateOf(drafts) };
  const reminderRows = reminders.ok
    ? reminders.data.reminders
        .filter((r) => !r.done)
        .map((r) => ({
          due: r.inDays <= 0,
          row: {
            id: r.id, kind: "reminder", what: r.inDays <= 0 ? `Reminder, due ${day(r.due)}` : `Reminder for ${day(r.due)}`, title: r.text, who: `Set on ${day(r.createdOn)}`, source: "A reminder in Books", note: "",
            // MyCA lets staff see a reminder but not tick it off.
            href: who.role === "staff" ? null : `/books/${slug}/entry/complete_reminder?for=${encodeURIComponent(r.id)}`, cta: "Mark as done",
          } satisfies NeedsRow,
        }))
    : [];
  return {
    state: "ready",
    rows: [
      ...(drafts.ok ? drafts.data.drafts.map((d) => draftRow(d, slug)) : []),
      ...(exceptions.ok
        ? exceptions.data.exceptions
            .filter((e) => e.status === "open")
            .map((e): NeedsRow => ({
              id: e.id, kind: "exception", what: "To sort out", title: e.title, who: "Found in your books", source: e.source === "bank" ? "From the bank statement" : "From your books", note: e.why,
              href: `/books/${slug}/entry/exception_decide?for=${encodeURIComponent(e.id)}`, cta: "Review",
            }))
        : []),
      ...reminderRows.filter((r) => r.due).map((r) => r.row),
    ],
    later: reminderRows.filter((r) => !r.due).map((r) => r.row),
    missing: [...(drafts.ok ? [] : ["saved drafts"]), ...(exceptions.ok ? [] : ["things to sort out"]), ...(reminders.ok ? [] : ["reminders"])],
    next: drafts.ok ? drafts.data.next : null,
  };
}
