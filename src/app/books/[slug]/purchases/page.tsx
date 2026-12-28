import type { Metadata } from "next";
import { Suspense } from "react";
import { BooksLoading } from "@/components/books/books-screens";
import { DailyPage } from "@/components/books/daily-page";
import { Parts } from "@/components/books/daily-parts";
import { Bills, Expenses, PURCHASE_PARTS, PurchaseAction, Suppliers } from "@/components/books/purchase-screens";
import { askBooks, readyBooks } from "@/lib/books/daily";
import { map, one, partOf, requirePageBooks, type Query } from "@/lib/books/page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Purchases" };

export default async function PurchasesPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Query> }) {
  const [{ slug }, q] = await Promise.all([params, searchParams]);
  const base = `/books/${slug}/purchases`;
  const books = await requirePageBooks(slug, base);
  const part = partOf(PURCHASE_PARTS, q.show);
  const after = one(q.after);
  const cursor = after ? { cursor: after } : {};
  return (
    <Suspense key={`${part}:${after}`} fallback={<BooksLoading access={books.access} title="Purchases" />}>
      <DailyPage
        books={books}
        href={part === "bills" ? base : `${base}?show=${part}`}
        title="Purchases"
        action={<PurchaseAction slug={slug} part={part} />}
        nav={<Parts base={base} parts={PURCHASE_PARTS} open={part} />}
        load={async (who) => {
          switch (part) {
            case "bills": {
              const shut = await readyBooks(who);
              if (shut) return { ok: false, ...shut };
              const [bills, dues] = await Promise.all([askBooks(who, "purchases", "list_bills", cursor), askBooks(who, "purchases", "supplier_dues")]);
              return map(bills, (r) => <Bills slug={slug} dues={dues.ok ? dues.data : null} {...r} />);
            }
            case "expenses": return map(askBooks(who, "purchases", "list_expenses"), (rows) => <Expenses rows={rows} />);
            case "suppliers": return map(askBooks(who, "purchases", "list_parties", { kind: "supplier", ...cursor }), (r) => <Suppliers slug={slug} {...r} />);
          }
        }}
      >
        {(screen) => screen}
      </DailyPage>
    </Suspense>
  );
}
