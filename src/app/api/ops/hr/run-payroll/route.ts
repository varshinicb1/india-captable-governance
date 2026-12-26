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
import { opsCompanyHasBooks } from "@/lib/books/ops";
import { computeIndianMonthlyPayroll, fmtMoney } from "@/lib/ops/templates";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { cityFromAddress, stateFromAddress } from "@/lib/templates/context";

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

    const [employees, letterhead, hasBooks] = await Promise.all([
      listHrEmployees(companyId),
      getLetterhead(companyId),
      opsCompanyHasBooks(companyId),
    ]);
    const active = employees.filter((e) => e.status !== "exited");
    if (active.length === 0) {
      return NextResponse.json(
        { error: "No active employees found in HR roster." },
        { status: 400, headers: BILLING_NO_STORE_HEADERS },
      );
    }

    const place = { state: stateFromAddress(letterhead.registeredAddress), city: cityFromAddress(letterhead.registeredAddress) };
    const breakdown = active.map((e) => ({
      emp: e,
      pay: computeIndianMonthlyPayroll(e.annualCtcInr, place),
    }));
    const totalEmployerPf = breakdown.reduce((s, r) => s + r.pay.employerPf, 0);
    const totalEmployerEsi = breakdown.reduce((s, r) => s + r.pay.employerEsi, 0);
    const sum = (k: "employeePf" | "employeeEsi" | "profTax" | "estTds") => breakdown.reduce((s, r) => s + r.pay[k], 0);
    const totalGross = breakdown.reduce((s, r) => s + r.pay.monthlyGross, 0);
    const totalNet = breakdown.reduce((s, r) => s + r.pay.netPay, 0);
    const totalDeductions = breakdown.reduce((s, r) => s + r.pay.totalDeductions, 0);

    // 1. Post the pay-out to the old Finance page, unless the company's accounts are kept in Books
    const tx = hasBooks ? null : await createFinanceTransaction({
      companyId: letterhead.id,
      txType: "pay_out",
      category: "Payroll",
      partyName: `Monthly Team Payroll (${payMonth})`,
      description: `${active.length} employees · Net ${fmtMoney(totalNet, letterhead.currency)} + Statutory ${fmtMoney(totalDeductions, letterhead.currency)}`,
      amountInr: totalGross,
      txDate: new Date().toISOString().slice(0, 10),
      referenceNo: `PAY-${new Date().toISOString().slice(0, 7)}`,
    });

    // 2. Auto-archive official Monthly Payroll Register on Company Letterhead in Document Vault
    const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
    const rows = breakdown
      .map(
        ({ emp, pay }) =>
          `| ${emp.employeeCode} | ${emp.fullName} | ${inr(pay.monthlyGross)} | ${inr(pay.employeePf)} | ${inr(pay.employeeEsi)} | ${inr(pay.profTax)} | ${inr(pay.estTds)} | ${inr(pay.netPay)} |`,
      )
      .join("\n");

    const bodyText = `**Payroll register (estimate) for ${payMonth}**
${letterhead.companyName} (CIN: ${letterhead.cin || "not recorded"})${place.state ? ` · Profession tax State: ${place.state}` : ""}
${tx ? `Finance ledger ref: ${tx.referenceNo} · ` : ""}Employees: ${active.length}

| Code | Employee | Gross | PF | ESI | PT | TDS (est.) | Net |
|---|---|---:|---:|---:|---:|---:|---:|
${rows}
| **Total** | | **${inr(totalGross)}** | **${inr(sum("employeePf"))}** | **${inr(sum("employeeEsi"))}** | **${inr(sum("profTax"))}** | **${inr(sum("estTds"))}** | **${inr(totalNet)}** |

Employer contributions on top of gross: PF ${inr(totalEmployerPf)}, ESI ${inr(totalEmployerEsi)}. Deposit PF (ECR) and ESI by the 15th of next month, and TDS by the 7th.

This register assumes full attendance and estimates TDS on the new regime from CTC. It is not a payroll run: before paying, adjust for loss of pay, joiners and leavers, arrears, actual TDS from each employee's declarations, and profession tax / LWF for States where employees actually work. PF uses the ₹25,000 wage ceiling in force from 17 September 2026.`;

    const vaultDoc = await createOpsDocument({
      companyId: letterhead.id,
      category: "hr",
      docType: "hr-payroll-register",
      title: `Payroll register (estimate), ${payMonth}`,
      counterparty: `${active.length} Active Employees`,
      bodyText,
      createdBy: "HR Payroll Engine",
    });

    // 3. Append immutable SHA-256 audit entry
    await appendAuditEntry({
      actor: g.ctx.actor,
      action: tx ? "PAYROLL_RUN_POSTED" : "PAYROLL_ESTIMATED",
      resourceType: "payroll_run",
      resourceId: tx?.id ?? vaultDoc.id,
      summary: `${tx ? "Posted" : "Estimated"} ${payMonth} payroll (₹${totalGross.toLocaleString("en-IN")} across ${active.length} employees) ${tx ? "to Finance Ledger & Vault" : "and saved the register to the Vault"}`,
      metadata: {
        payMonth,
        headcount: active.length,
        totalGross,
        totalNet,
        totalDeductions,
        financeTxId: tx?.id ?? null,
        vaultDocId: vaultDoc.id,
      },
    }).catch(() => {});

    return NextResponse.json(
      {
        ok: true,
        estimate: true,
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
