import type { Metadata } from "next";
import { Suspense } from "react";
import { BooksLoading, BooksNotReady, BooksGstScreen } from "@/components/books/books-screens";
import { mycaNotice } from "@/lib/books/config";
import { loadBooks } from "@/lib/books/load";
import { deadlinesHref, requirePageBooks } from "@/lib/books/page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "GST from your books" };

type Books = Awaited<ReturnType<typeof requirePageBooks>>;

export default async function BooksGstPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const books = await requirePageBooks(slug, `/books/${slug}/gst`);
  return (
    <Suspense fallback={<BooksLoading access={books.access} title="GST" />}>
      <Gst {...books} />
    </Suspense>
  );
}

async function Gst({ ctx, access, person }: Books) {
  const [books, datesHref] = await Promise.all([loadBooks(access, person), deadlinesHref(ctx)]);
  if (books.state === "ready") return <BooksGstScreen access={access} books={books.overview} datesHref={datesHref} />;
  return <BooksNotReady access={access} state={books.state} notice={mycaNotice()} retryHref={`/books/${access.slug}/gst`} />;
}
