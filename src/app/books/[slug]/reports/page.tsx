import type { Metadata } from "next";
import { Suspense } from "react";
import { BooksLoading } from "@/components/books/books-screens";
import { DailyPage } from "@/components/books/daily-page";
import { Parts } from "@/components/books/daily-parts";
import { BalanceSheet, CashFlow, Dates, ForTally, History, ProfitAndLoss, REPORT_PARTS, TrialBalance } from "@/components/books/report-screens";
import { askBooks } from "@/lib/books/daily";
import { todayIso, yearStart } from "@/lib/books/format";
import { dateOf, map, partOf, requirePageBooks, type Query } from "@/lib/books/page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Query> }) {
  const [{ slug }, q] = await Promise.all([params, searchParams]);
  const base = `/books/${slug}/reports`;
  const books = await requirePageBooks(slug, base);
  const part = partOf(REPORT_PARTS, q.show);
  const to = dateOf(q.to) ?? todayIso();
  const from = dateOf(q.from) ?? yearStart(to);
  const ranged = part === "profit" || part === "cash-flow";
  return (
    <Suspense key={`${part}:${from}:${to}`} fallback={<BooksLoading access={books.access} title="Reports" />}>
      <DailyPage
        books={books}
        href={part === "profit" ? base : `${base}?show=${part}`}
        title="Reports"
        nav={
          <div className="space-y-4">
            <Parts base={base} parts={REPORT_PARTS} open={part} />
            {(ranged || part === "balance-sheet") && <Dates base={base} show={part} from={ranged ? from : null} to={to} />}
          </div>
        }
        load={async (who) => {
          switch (part) {
            case "profit": return map(askBooks(who, "reports", "profit_and_loss", { from, to }), (r) => <ProfitAndLoss slug={slug} from={from} to={to} report={r} />);
            case "balance-sheet": return map(askBooks(who, "reports", "balance_sheet", { asOf: to }), (r) => <BalanceSheet slug={slug} to={to} report={r} />);
            case "cash-flow": return map(askBooks(who, "reports", "cash_flow_statement", { from, to }), (r) => <CashFlow slug={slug} from={from} to={to} report={r} />);
            case "trial-balance": return map(askBooks(who, "reports", "trial_balance"), (r) => <TrialBalance slug={slug} report={r} />);
            case "history": return map(askBooks(who, "reports", "audit_trail", { limit: 50 }), (r) => <History {...r} />);
            case "tally": return { ok: true, data: <ForTally slug={slug} /> };
          }
        }}
      >
        {(screen) => screen}
      </DailyPage>
    </Suspense>
  );
}
