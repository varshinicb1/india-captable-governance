import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { requireOpsAccess, requireOpsRecordAccess } from "@/lib/access/ops-guard";
import { BILLING_NO_STORE_HEADERS, enforceBillingMutationGuard } from "@/lib/billing/core";
import {
  createFinanceTransaction,
  createOpsDocument,
  getLetterhead,
  listHrEmployees,
} from "@/lib/ops/store";
import { computeIndianMonthlyPayroll } from "@/lib/ops/templates";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status, headers: BILLING_NO_STORE_HEADERS });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as { payMonth?: string; companyId?: string };
    const g = await requireOpsAccess(req, "write", body.companyId ?? null, "hr");
    if (!g.ok) return g.response;
    const companyId = g.ctx.companyId;
    const payMonth =
      body.payMonth?.trim() ||
      new Date().toLocaleDateString("en-IN", { month: "long", year: "numeric" });

    const [employees, letterhead] = await Promise.all([
      listHrEmployees(companyId),
      getLetterhead(companyId),
    ]);
    const active = employees.filter((e) => e.status !== "exited");
    if (active.length === 0) {
      return NextResponse.json(
        { error: "No active employees found in HR roster." },
        { status: 400, headers: BILLING_NO_STORE_HEADERS },
      );
    }

    const breakdown = active.map((e) => ({
      emp: e,
      pay: computeIndianMonthlyPayroll(e.annualCtcInr),
    }));
    const totalGross = breakdown.reduce((s, r) => s + r.pay.monthlyGross, 0);
    const totalNet = breakdown.reduce((s, r) => s + r.pay.netPay, 0);
    const totalDeductions = breakdown.reduce((s, r) => s + r.pay.totalDeductions, 0);

    // 1. Auto-post Payroll Pay-Out into the Finance Ledger
    const tx = await createFinanceTransaction({
      companyId: letterhead.id,
      txType: "pay_out",
      category: "Payroll",
      partyName: `Monthly Team Payroll (${payMonth})`,
      description: `${active.length} employees · Net ${letterhead.currency} ${totalNet.toLocaleString("en-US")} + Statutory ${totalDeductions.toLocaleString("en-US")}`,
      amountInr: totalGross,
      txDate: new Date().toISOString().slice(0, 10),
      referenceNo: `PAY-${new Date().toISOString().slice(0, 7)}`,
    });

    // 2. Auto-archive official Monthly Payroll Register on Company Letterhead in Document Vault
    const lines = breakdown
      .map(
        ({ emp, pay }) =>
          `${emp.employeeCode}  ${emp.fullName.padEnd(22)}  Gross: ₹${pay.monthlyGross.toLocaleString("en-IN").padStart(9)}  Ded: ₹${pay.totalDeductions.toLocaleString("en-IN").padStart(7)}  Net: ₹${pay.netPay.toLocaleString("en-IN").padStart(9)}`,
      )
      .join("\n");

    const bodyText = `OFFICIAL MONTHLY PAYROLL REGISTER — ${payMonth.toUpperCase()}
Entity: ${letterhead.companyName} (CIN: ${letterhead.cin || "Pending"})
Finance Ledger Ref: ${tx.referenceNo} · Employees Covered: ${active.length}

EMPLOYEE DISBURSEMENT SUMMARY
--------------------------------------------------------------------------------
${lines}
--------------------------------------------------------------------------------
TOTAL MONTHLY GROSS PAYROLL:      ₹${totalGross.toLocaleString("en-IN")}
TOTAL STATUTORY (EPF + PT + TDS): ₹${totalDeductions.toLocaleString("en-IN")}
TOTAL NET BANK DISBURSAL:         ₹${totalNet.toLocaleString("en-IN")}

Posted automatically to SutraLedger Finance & Profit Ledger (${tx.id}).`;

    const vaultDoc = await createOpsDocument({
      companyId: letterhead.id,
      category: "hr",
      docType: "hr-payroll-register",
      title: `Monthly Payroll Register — ${payMonth}`,
      counterparty: `${active.length} Active Employees`,
      bodyText,
      createdBy: "HR Payroll Engine",
    });

    // 3. Append immutable SHA-256 audit entry
    await appendAuditEntry({
      actor: g.ctx.actor,
      action: "PAYROLL_RUN_POSTED",
      resourceType: "payroll_run",
      resourceId: tx.id,
      summary: `Posted ${payMonth} payroll (₹${totalGross.toLocaleString("en-IN")} across ${active.length} employees) to Finance Ledger & Vault`,
      metadata: {
        payMonth,
        headcount: active.length,
        totalGross,
        totalNet,
        totalDeductions,
        financeTxId: tx.id,
        vaultDocId: vaultDoc.id,
      },
    }).catch(() => {});

    return NextResponse.json(
      {
        ok: true,
        payMonth,
        headcount: active.length,
        totalGross,
        totalNet,
        totalDeductions,
        financeTx: tx,
        vaultDoc,
      },
      { status: 201, headers: BILLING_NO_STORE_HEADERS },
    );
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to run monthly payroll", { error: err instanceof Error ? err.message : String(err) }), "Failed to run monthly payroll") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}
