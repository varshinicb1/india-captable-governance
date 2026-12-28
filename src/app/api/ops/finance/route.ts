import { financeEntrySchema } from "@/lib/ops/input";
import { saveOnce } from "@/lib/save-once";
import { NextResponse } from "next/server";
import { refuseFields, readJson } from "@/lib/access/http";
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
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const body = read.body as Record<string, unknown>;
    const parsed = financeEntrySchema.safeParse(body);
    if (!parsed.success) return refuseFields(parsed.error);
    const { txType } = parsed.data;
    const category = parsed.data.category || (txType === "pay_in" ? "Client Revenue" : "Operations");

    const g = await requireOpsAccess(req, "write", typeof body.companyId === "string" ? body.companyId : null, "finance");
    if (!g.ok) return g.response;
    return await saveOnce(req, g.ctx.userId, "finance entry", read.body, async () => {
      const companyId = g.ctx.companyId;
      const transaction = await createFinanceTransaction({ companyId, ...parsed.data, category });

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
    });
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
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const body = read.body as Record<string, unknown>;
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
