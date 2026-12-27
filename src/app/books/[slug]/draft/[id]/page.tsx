import type { Metadata } from "next";
import { Suspense } from "react";
import { BooksLoading } from "@/components/books/books-screens";
import { textLink } from "@/components/books/daily-parts";
import { DownloadButton } from "@/components/books/download-button";
import { DailyPage } from "@/components/books/daily-page";
import { DraftCheck } from "@/components/books/draft-check";
import { Finished } from "@/components/books/check-and-post";
import { checkDraft } from "@/lib/books/daily";
import { day } from "@/lib/books/format";
import { labelOf } from "@/lib/books/forms";
import { fromPaper, preparedBy } from "@/lib/books/needs-you";
import { requirePageBooks } from "@/lib/books/page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Saved draft" };

export default async function DraftPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id: raw } = await params;
  const id = decodeURIComponent(raw);
  const href = `/books/${slug}/draft/${encodeURIComponent(id)}`;
  const books = await requirePageBooks(slug, href);
  return (
    <Suspense fallback={<BooksLoading access={books.access} title="Check a draft" />}>
      <DailyPage books={books} href={href} title="Check a draft" load={(who) => checkDraft(who, id)}>
        {(d) => (
          <>
            {d.draft && (
              <div className="max-w-2xl space-y-1 text-[14px] text-fg-secondary">
                <p className="text-[15px] font-medium text-fg">{labelOf(d.draft.name)}</p>
                <p>{preparedBy(d.draft)} on {day(d.draft.createdAt, true)}. {fromPaper(d.draft.sources)}.</p>
                {d.draft.papers.map((p) => <DownloadButton key={p.sha256} slug={slug} query={`file=paper&for=${p.sha256}`} className={textLink}>{`Get ${p.label}`}</DownloadButton>)}
                {d.draft.note && <p className="break-words">Note: {d.draft.note}</p>}
              </div>
            )}
            {d.state === "finished" && <Finished how={d.how} backHref={`/books/${slug}/needs-you`} backLabel="Back to Needs you" />}
            {d.state === "elsewhere" && <p className="max-w-2xl text-[15px] text-fg-secondary">{d.draft.summary} This kind of entry can&apos;t be posted from here yet.</p>}
            {(d.state === "ready" || d.state === "blocked") && <DraftCheck slug={slug} draft={d.draft} first={d} />}
          </>
        )}
      </DailyPage>
    </Suspense>
  );
}
