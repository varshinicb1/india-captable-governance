import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { requireOpsAccess, requireOpsRecordAccess } from "@/lib/access/ops-guard";
import { BILLING_NO_STORE_HEADERS, enforceBillingMutationGuard } from "@/lib/billing/core";
import {
  createFinanceTransaction,
  listFinanceTransactions,
  markCommissionPaid,
  type FinanceTxRecord,
} from "@/lib/ops/store";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

function computeFinanceSummary(transactions: FinanceTxRecord[]) {
  const totalPayIn = transactions
    .filter((t) => t.txType === "pay_in")
    .reduce((acc, t) => acc + t.amountInr, 0);
  const totalPayOut = transactions
    .filter((t) => t.txType === "pay_out")
    .reduce((acc, t) => acc + t.amountInr, 0);
  const pendingCommissions = transactions
    .filter((t) => t.commissionStatus === "pending")
    .reduce((acc, t) => acc + t.commissionAmountInr, 0);
  const paidCommissions = transactions
    .filter((t) => t.commissionStatus === "paid")
    .reduce((acc, t) => acc + t.commissionAmountInr, 0);
  const netProfit = totalPayIn - totalPayOut;
  const profitMarginPct = totalPayIn > 0 ? Math.round((netProfit / totalPayIn) * 1000) / 10 : 0;

  return {
    totalPayIn,
    totalPayOut,
    pendingCommissions,
    paidCommissions,
    netProfit,
    profitMarginPct,
  };
}

export async function GET(req: Request) {
  try {
    const g = await requireOpsAccess(req, "read", new URL(req.url).searchParams.get("company"), "finance");
    if (!g.ok) return g.response;
    const companyId = g.ctx.companyId;
    const transactions = await listFinanceTransactions(companyId);
    return NextResponse.json(
      { transactions, summary: computeFinanceSummary(transactions) },
      { headers: BILLING_NO_STORE_HEADERS },
    );
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to load finance ledger", { error: err instanceof Error ? err.message : String(err) }), "Failed to load finance ledger") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}

export async function POST(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status, headers: BILLING_NO_STORE_HEADERS });
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const txType = body.txType === "pay_out" ? "pay_out" : "pay_in";
    const category = typeof body.category === "string" && body.category.trim() ? body.category.trim() : txType === "pay_in" ? "Client Revenue" : "Operations";
    const partyName = typeof body.partyName === "string" ? body.partyName.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const amountInr = Math.round(Number(body.amountInr ?? 0));
    const commissionRatePct = Number(body.commissionRatePct ?? 0);
    const commissionAgent = typeof body.commissionAgent === "string" ? body.commissionAgent.trim() : null;
    const txDate =
      typeof body.txDate === "string" && body.txDate.trim()
        ? body.txDate.trim()
        : new Date().toISOString().slice(0, 10);
    const referenceNo = typeof body.referenceNo === "string" ? body.referenceNo.trim() : undefined;

    if (partyName.length < 2 || amountInr <= 0) {
      return NextResponse.json(
        { error: "Counterparty name and a positive INR amount are required." },
        { status: 400, headers: BILLING_NO_STORE_HEADERS },
      );
    }

    const g = await requireOpsAccess(req, "write", typeof body.companyId === "string" ? body.companyId : null, "finance");
    if (!g.ok) return g.response;
    const companyId = g.ctx.companyId;
    const transaction = await createFinanceTransaction({
      companyId,
      txType,
      category,
      partyName,
      description,
      amountInr,
      commissionRatePct,
      commissionAgent,
      txDate,
      referenceNo,
    });

    await appendAuditEntry({
      actor: g.ctx.actor,
      action: txType === "pay_in" ? "FINANCE_PAY_IN_RECORDED" : "FINANCE_PAY_OUT_RECORDED",
      resourceType: "finance_transaction",
      resourceId: transaction.id,
      summary: `${txType === "pay_in" ? "Pay-In" : "Pay-Out"} ${transaction.amountInr.toLocaleString("en-IN")} — ${transaction.partyName} (${transaction.category})`,
      metadata: {
        companyId: transaction.companyId,
        txType,
        category: transaction.category,
        amountInr: transaction.amountInr,
        commissionAmountInr: transaction.commissionAmountInr,
      },
    }).catch(() => {});

    const transactions = await listFinanceTransactions(transaction.companyId);
    return NextResponse.json(
      { transaction, transactions, summary: computeFinanceSummary(transactions) },
      { status: 201, headers: BILLING_NO_STORE_HEADERS },
    );
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to record transaction", { error: err instanceof Error ? err.message : String(err) }), "Failed to record transaction") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}

export async function PATCH(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status, headers: BILLING_NO_STORE_HEADERS });
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const txId = typeof body.txId === "string" ? body.txId.trim() : "";
    if (!txId) {
      return NextResponse.json(
        { error: "Missing txId to settle commission." },
        { status: 400, headers: BILLING_NO_STORE_HEADERS },
      );
    }

    const g = await requireOpsRecordAccess(req, "write", "finance_transactions", txId, "finance");
    if (!g.ok) return g.response;
    const payout = await markCommissionPaid(txId);
    if (!payout) {
      return NextResponse.json(
        { error: "Pending commission not found or already settled." },
        { status: 404, headers: BILLING_NO_STORE_HEADERS },
      );
    }

    await appendAuditEntry({
      actor: g.ctx.actor,
      action: "COMMISSION_SETTLED",
      resourceType: "finance_transaction",
      resourceId: payout.id,
      summary: `Settled commission ₹${payout.amountInr.toLocaleString("en-IN")} to ${payout.partyName} (auto-posted payout ${payout.referenceNo})`,
      metadata: { sourceTxId: txId, payoutTxId: payout.id, amountInr: payout.amountInr },
    }).catch(() => {});

    const transactions = await listFinanceTransactions(payout.companyId);
    return NextResponse.json(
      { payout, transactions, summary: computeFinanceSummary(transactions) },
      { headers: BILLING_NO_STORE_HEADERS },
    );
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to settle commission", { error: err instanceof Error ? err.message : String(err) }), "Failed to settle commission") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}
