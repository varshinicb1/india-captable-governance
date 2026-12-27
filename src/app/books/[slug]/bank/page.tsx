import type { Metadata } from "next";
import { Suspense } from "react";
import { BooksLoading } from "@/components/books/books-screens";
import { DailyPage } from "@/components/books/daily-page";
import { Accounts, BANK_PARTS, BankAction, CashAhead, Rules, Statement } from "@/components/books/bank-screens";
import { Parts } from "@/components/books/daily-parts";
import { askBooks } from "@/lib/books/daily";
import { map, one, partOf, requirePageBooks, type Query } from "@/lib/books/page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Bank" };

const FEW = 50;
const MANY = 200;

export default async function BankPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Query> }) {
  const [{ slug }, q] = await Promise.all([params, searchParams]);
  const base = `/books/${slug}/bank`;
  const books = await requirePageBooks(slug, base);
  const part = partOf(BANK_PARTS, q.show);
  const limit = one(q.more) ? MANY : FEW;
  return (
    <Suspense key={`${part}:${limit}`} fallback={<BooksLoading access={books.access} title="Bank" />}>
      <DailyPage
        books={books}
        href={part === "statement" ? base : `${base}?show=${part}`}
        title="Bank"
        action={<BankAction slug={slug} part={part} />}
        nav={<Parts base={base} parts={BANK_PARTS} open={part} />}
        load={(who) => {
          switch (part) {
            case "statement": return map(askBooks(who, "bank", "bank_reconciliation", { status: "all", limit }), (r) => <Statement slug={slug} bank={r} more={limit === FEW && r.lines.length >= FEW ? `${base}?more=1` : null} />);
            case "accounts": return map(askBooks(who, "bank", "list_bank_accounts"), (r) => <Accounts {...r} />);
            case "rules": return map(askBooks(who, "bank", "list_bank_rules"), (r) => <Rules slug={slug} {...r} />);
            case "ahead": return map(askBooks(who, "bank", "cash_forecast"), (r) => <CashAhead {...r} />);
          }
        }}
      >
        {(screen) => screen}
      </DailyPage>
    </Suspense>
  );
}
