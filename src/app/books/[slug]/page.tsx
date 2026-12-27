import type { Metadata } from "next";
import { Suspense } from "react";
import { BooksLoading, BooksNotReady, BooksOverviewScreen } from "@/components/books/books-screens";
import { mycaNotice } from "@/lib/books/config";
import { loadBooks } from "@/lib/books/load";
import { requirePageBooks } from "@/lib/books/page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Books" };

type Books = Awaited<ReturnType<typeof requirePageBooks>>;

export default async function BooksOverviewPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const books = await requirePageBooks(slug, `/books/${slug}`);
  return (
    <Suspense fallback={<BooksLoading access={books.access} title="Books" />}>
      <Overview {...books} />
    </Suspense>
  );
}

async function Overview({ access, person }: Books) {
  const books = await loadBooks(access, person);
  if (books.state === "ready") return <BooksOverviewScreen access={access} books={books.overview} />;
  return <BooksNotReady access={access} state={books.state} notice={mycaNotice()} retryHref={`/books/${access.slug}`} />;
}
