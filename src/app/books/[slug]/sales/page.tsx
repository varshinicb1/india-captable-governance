import type { Metadata } from "next";
import { Suspense } from "react";
import { BooksLoading } from "@/components/books/books-screens";
import { DailyPage } from "@/components/books/daily-page";
import { Parts } from "@/components/books/daily-parts";
import { CreditNotes, Customers, Invoices, Monthly, Quotes, ReminderWording, SALES_PARTS, SalesAction } from "@/components/books/sales-screens";
import { askBooks } from "@/lib/books/daily";
import { roleMay } from "@/lib/books/owner-money";
import { map, one, partOf, requirePageBooks, type Query } from "@/lib/books/page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sales" };

export default async function SalesPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Query> }) {
  const [{ slug }, q] = await Promise.all([params, searchParams]);
  const base = `/books/${slug}/sales`;
  const books = await requirePageBooks(slug, base);
  const part = partOf(SALES_PARTS, q.show);
  const after = one(q.after);
  const nav = <Parts base={base} parts={SALES_PARTS} open={part} />;
  return (
    <Suspense key={`${part}:${after}`} fallback={<BooksLoading access={books.access} title="Sales" />}>
      <DailyPage
        books={books}
        href={part === "invoices" ? base : `${base}?show=${part}`}
        title="Sales"
        action={<SalesAction slug={slug} part={part} />}
        nav={nav}
        load={(who) => {
          switch (part) {
            case "invoices": return map(askBooks(who, "sales", "list_invoices"), (rows) => <Invoices slug={slug} rows={rows} canSetAddress={roleMay(books.access.role, "set_business_address")} />);
            case "quotes": return map(askBooks(who, "sales", "list_quotes"), (r) => <Quotes slug={slug} {...r} />);
            case "credit-notes": return map(askBooks(who, "sales", "list_credit_notes"), (rows) => <CreditNotes slug={slug} rows={rows} />);
            case "monthly": return map(askBooks(who, "sales", "list_recurring"), (r) => <Monthly slug={slug} {...r} />);
            case "customers": return map(askBooks(who, "sales", "list_parties", { kind: "customer", ...(after ? { cursor: after } : {}) }), (r) => <Customers slug={slug} {...r} />);
            case "reminders": return map(askBooks(who, "sales", "collection_drafts"), (r) => <ReminderWording {...r} />);
          }
        }}
      >
        {(screen) => screen}
      </DailyPage>
    </Suspense>
  );
}
