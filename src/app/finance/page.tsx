import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageOpsAccess } from "@/lib/access/server";
import { getLetterhead, listFinanceTransactions } from "@/lib/ops/store";
import { FinanceLedger, type FinanceSummary } from "@/components/ops/finance-ledger";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pay-In, Pay-Out, Commissions & Profit Ledger — SutraLedger OS",
  description:
    "Multi-company treasury ledger tracking India (INR) & US (USD) Pay-Ins, Pay-Outs, partner commissions, and real-time Net Profit margins.",
};

export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string }>;
}) {
  const { company } = await searchParams;
  const access = await requirePageOpsAccess(company, "/finance", "finance");
  const companyId = access.companyId;
  const [activeCompany, companies, transactions] = await Promise.all([
    getLetterhead(companyId),
    Promise.resolve(access.companies),
    listFinanceTransactions(companyId),
  ]);

  const totalPayIn = transactions.filter((t) => t.txType === "pay_in").reduce((s, t) => s + t.amountInr, 0);
  const totalPayOut = transactions.filter((t) => t.txType === "pay_out").reduce((s, t) => s + t.amountInr, 0);
  const pendingCommissions = transactions
    .filter((t) => t.commissionStatus === "pending")
    .reduce((s, t) => s + t.commissionAmountInr, 0);
  const paidCommissions = transactions
    .filter((t) => t.commissionStatus === "paid")
    .reduce((s, t) => s + t.commissionAmountInr, 0);
  const netProfit = totalPayIn - totalPayOut;
  const profitMarginPct = totalPayIn > 0 ? Math.round((netProfit / totalPayIn) * 1000) / 10 : 0;

  const summary: FinanceSummary = {
    totalPayIn,
    totalPayOut,
    pendingCommissions,
    paidCommissions,
    netProfit,
    profitMarginPct,
  };

  return (
    <Suspense fallback={<div className="p-8 text-xs text-fg-muted">Loading Finance Ledger…</div>}>
      <FinanceLedger
        key={activeCompany.id}
        activeCompany={activeCompany}
        companies={companies}
        initialTransactions={transactions}
        initialSummary={summary}
      />
    </Suspense>
  );
}
