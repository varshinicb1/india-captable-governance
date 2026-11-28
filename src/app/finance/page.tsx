import type { Metadata } from "next";
import { listFinanceTransactions } from "@/lib/ops/store";
import { FinanceLedger, type FinanceSummary } from "@/components/ops/finance-ledger";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pay-In, Pay-Out, Commissions & Profit Ledger — SutraLedger OS",
  description:
    "Track company Pay-Ins, Pay-Outs, sales/partner commissions with 1-click settlement, and live Net Profit margins.",
};

export default async function FinancePage() {
  const transactions = await listFinanceTransactions();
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

  return <FinanceLedger initialTransactions={transactions} initialSummary={summary} />;
}
