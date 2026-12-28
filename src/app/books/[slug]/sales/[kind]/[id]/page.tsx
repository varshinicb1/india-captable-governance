import type { Metadata } from "next";
import { Suspense } from "react";
import { BooksLoading } from "@/components/books/books-screens";
import { DailyPage } from "@/components/books/daily-page";
import { PaperScreen } from "@/components/books/sales-screens";
import { notFound } from "next/navigation";
import { askBooks } from "@/lib/books/daily";
import { roleMay } from "@/lib/books/owner-money";
import { map, requirePageBooks } from "@/lib/books/page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sales" };

export default async function PaperPage({ params }: { params: Promise<{ slug: string; kind: string; id: string }> }) {
  const { slug, kind, id: raw } = await params;
  const id = decodeURIComponent(raw);
  const path = `/books/${slug}/sales/${kind}/${encodeURIComponent(id)}`;
  const books = await requirePageBooks(slug, path);
  if (kind !== "invoice" && kind !== "quote") notFound();
  return (
    <Suspense fallback={<BooksLoading access={books.access} title={id} />}>
      <DailyPage
        books={books}
        href={path}
        title={id}
        load={(who) => map(askBooks(who, "sales", kind === "invoice" ? "invoice_document" : "quote_document", { id }), (paper) => <PaperScreen slug={slug} kind={kind} paper={paper} canSetAddress={roleMay(books.access.role, "set_business_address")} />)}
      >
        {(screen) => screen}
      </DailyPage>
    </Suspense>
  );
}
