import Link from "next/link";
import type { NeedsRow, NeedsYou } from "@/lib/books/needs-you";
import { textLink } from "./daily-parts";

/** What waits for a person: what it is, who prepared it, from which paper, and the button to check it. */
export function NeedsList({ rows, check = true }: { rows: NeedsRow[]; check?: boolean }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={`${r.kind}:${r.id}`} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <div className="min-w-0">
            <p className="text-[13px] text-fg-muted">{r.what}</p>
            <p className="mt-0.5 break-words text-[15px] font-medium text-fg">{r.title}</p>
            <p className="mt-0.5 break-words text-[13px] text-fg-secondary">{r.who}. {r.source}.</p>
            {r.note && <p className="mt-0.5 break-words text-[13px] text-fg-secondary">{r.note}</p>}
          </div>
          {check && r.kind !== "reminder" && <Link href={r.href} className="btn btn-secondary btn-sm shrink-0 self-start sm:self-auto">{r.cta}</Link>}
        </li>
      ))}
    </ul>
  );
}

export const missingLine = (missing: string[]): string | null =>
  missing.length > 0 ? `MyCA didn't send the ${missing.join(" or the ")} just now, so this list may be short.` : null;

const ON_TODAY = 4;

/** On Today. Silent when there is nothing to do or MyCA doesn't answer: the rest of Today doesn't depend on it. */
export function NeedsYouToday({ slug, needs }: { slug: string; needs: NeedsYou }) {
  if (needs.state !== "ready" || needs.rows.length === 0) return null;
  const missing = missingLine(needs.missing);
  const all = needs.rows.length > ON_TODAY || needs.next !== null;
  return (
    <section className="surface-card px-5 py-3 sm:px-6" aria-label="Needs you, from your books">
      <h2 className="section-title pt-1">Needs you in the books</h2>
      <NeedsList rows={needs.rows.slice(0, ON_TODAY)} />
      {missing && <p className="py-2 text-[13px] text-fg-muted">{missing}</p>}
      {(all || needs.rows.some((r) => r.kind === "reminder")) && <Link href={`/books/${slug}/needs-you`} className={textLink}>{all ? "See everything" : "Open the list"}</Link>}
    </section>
  );
}
