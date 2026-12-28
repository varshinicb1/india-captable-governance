import type { Metadata } from "next";
import { Suspense } from "react";
import { BooksLoading } from "@/components/books/books-screens";
import { DailyPage } from "@/components/books/daily-page";
import { EntryForm } from "@/components/books/entry-form";
import { notFound } from "next/navigation";
import { prepareEntry } from "@/lib/books/entry";
import { formOf, isChange } from "@/lib/books/forms";
import { one, requirePageBooks, type Query } from "@/lib/books/page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Books entry" };

const BACK = { sales: "Back to Sales", purchases: "Back to Purchases", bank: "Back to Bank", reports: "Back to Reports", "needs-you": "Back to Needs you" } as const;

export default async function EntryPage({ params, searchParams }: { params: Promise<{ slug: string; change: string }>; searchParams: Promise<Query> }) {
  const [{ slug, change }, q] = await Promise.all([params, searchParams]);
  const [id, to] = [one(q.for), one(q.to)];
  const base = `/books/${slug}/entry/${encodeURIComponent(change)}`;
  const query = new URLSearchParams({ ...(id ? { for: id } : {}), ...(to ? { to } : {}) }).toString();
  const href = query ? `${base}?${query}` : base;
  const books = await requirePageBooks(slug, href);
  if (!isChange(change)) notFound();
  const form = formOf(change);
  return (
    <Suspense fallback={<BooksLoading access={books.access} title={form.title} />}>
      <DailyPage books={books} href={href} title={form.title} load={(who) => prepareEntry(who, change, id, to)}>
        {(entry) => <EntryForm slug={slug} name={change} entry={entry} backHref={`/books/${slug}/${form.page}`} backLabel={BACK[form.page]} againHref={form.needsRow ? undefined : base} />}
      </DailyPage>
    </Suspense>
  );
}
