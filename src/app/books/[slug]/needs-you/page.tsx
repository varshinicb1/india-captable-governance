import type { Metadata } from "next";
import { Suspense } from "react";
import { BooksLoading } from "@/components/books/books-screens";
import { DailyPage } from "@/components/books/daily-page";
import { More } from "@/components/books/daily-parts";
import { missingLine, NeedsList } from "@/components/books/needs-list";
import { askBooks } from "@/lib/books/daily";
import { day, plural } from "@/lib/books/format";
import { loadNeedsYou } from "@/lib/books/needs-you";
import { one, requirePageBooks, type Query } from "@/lib/books/page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Needs you" };

const FAILED = { consent: "CONSENT_REQUIRED", not_linked: "COMPANY_NOT_LINKED", busy: "BUSY", down: "UNAVAILABLE" } as const;

export default async function NeedsYouPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Query> }) {
  const [{ slug }, q] = await Promise.all([params, searchParams]);
  const href = `/books/${slug}/needs-you`;
  const books = await requirePageBooks(slug, href);
  const after = one(q.after);
  return (
    <Suspense key={after} fallback={<BooksLoading access={books.access} title="Needs you" />}>
      <DailyPage
        books={books}
        href={href}
        title="Needs you"
        line="Prepared for you to check. Nothing here is in the books until someone posts it."
        load={async (who) => {
          const needs = await loadNeedsYou(who, slug, after);
          if (needs.state !== "ready") return { ok: false, error: FAILED[needs.state] };
          const automation = await askBooks(who, "needs-you", "automation_status");
          return { ok: true, data: { needs, lastRun: automation.ok ? automation.data.lastRun : "" } };
        }}
      >
        {({ needs, lastRun }) => {
          const missing = missingLine(needs.missing);
          return (
            <div className="space-y-4">
              <section className="surface-card px-5 py-2 sm:px-6">
                {needs.rows.length > 0 ? <NeedsList rows={needs.rows} /> : <p className="py-4 text-[15px] text-fg-secondary">{missing ? "Nothing to show yet." : "Nothing needs you right now."}</p>}
                <More href={needs.next && `${href}?after=${encodeURIComponent(needs.next)}`} label="Show older drafts" />
              </section>
              {missing && <p className="text-[14px] text-fg-secondary">{missing}</p>}
              {needs.later.length > 0 && (
                <details className="surface-card px-5 py-2 sm:px-6">
                  <summary className="flex min-h-11 cursor-pointer items-center text-[14px] font-medium text-fg">{plural(needs.later.length, "later reminder")}</summary>
                  <NeedsList rows={needs.later} />
                </details>
              )}
              {lastRun && <p className="text-[13px] text-fg-muted">The books were last looked through on {day(lastRun, true)}.</p>}
            </div>
          );
        }}
      </DailyPage>
    </Suspense>
  );
}
