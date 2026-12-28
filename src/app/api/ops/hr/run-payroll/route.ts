import { claimMonth, finishMonth, freeMonth, monthLabel, parseMonth, thisMonth } from "@/lib/ops/payroll-month";
import { NextResponse } from "next/server";
import { readJson } from "@/lib/access/http";
import { logger } from "@/lib/logger";
import { requireOpsAccess } from "@/lib/access/ops-guard";
import { BILLING_NO_STORE_HEADERS, enforceBillingMutationGuard } from "@/lib/billing/core";
import {
  createOpsDocument,
  getLetterhead,
  listHrEmployees,
} from "@/lib/ops/store";
import { computeIndianMonthlyPayroll } from "@/lib/ops/templates";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { cityFromAddress, stateFromAddress } from "@/lib/templates/context";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status, headers: BILLING_NO_STORE_HEADERS });
  }

  let claimed: { companyId: string; month: string } | null = null;
  try {
    const read = await readJson(req, { optional: true });
    if (!read.ok) return read.response;
    const body = read.body;
    const month = body.payMonth === undefined || body.payMonth === "" ? thisMonth() : parseMonth(body.payMonth);
    if (!month || month > thisMonth()) {
      const error = month ? `${monthLabel(month)} hasn't started yet. Choose this month or an earlier one.` : "Choose a month, like 2026-12.";
      return NextResponse.json({ error, details: { payMonth: [error] } }, { status: 400, headers: BILLING_NO_STORE_HEADERS });
    }
    const g = await requireOpsAccess(req, "write", typeof body.companyId === "string" ? body.companyId : null, "hr");
    if (!g.ok) return g.response;
    const companyId = g.ctx.companyId;
    const payMonth = monthLabel(month);

    const [employees, letterhead] = await Promise.all([
      listHrEmployees(companyId),
      getLetterhead(companyId),
    ]);
    const active = employees.filter((e) => e.status !== "exited" && !(e.joiningDate.slice(0, 7) > month && /^\d{4}-/.test(e.joiningDate)));
    if (active.length === 0) {
      return NextResponse.json(
        { error: `Nobody was on the team in ${payMonth}. Add an employee first.` },
        { status: 400, headers: BILLING_NO_STORE_HEADERS },
      );
    }

    if (!(await claimMonth(companyId, "payroll", month))) {
      return NextResponse.json(
        { error: `${payMonth} payroll is already saved in your documents. Delete that register first if you need to run it again.` },
        { status: 409, headers: BILLING_NO_STORE_HEADERS },
      );
    }
    claimed = { companyId, month };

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

    // Save the register in the company's documents. It is an estimate: nothing is posted to Finance or to the books.
    const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
    const rows = breakdown
      .map(
        ({ emp, pay }) =>
          `| ${emp.employeeCode} | ${emp.fullName} | ${inr(pay.monthlyGross)} | ${inr(pay.employeePf)} | ${inr(pay.employeeEsi)} | ${inr(pay.profTax)} | ${inr(pay.estTds)} | ${inr(pay.netPay)} |`,
      )
      .join("\n");

    const bodyText = `**Payroll register (estimate) for ${payMonth}**
${letterhead.companyName} (CIN: ${letterhead.cin || "not recorded"})${place.state ? ` · Profession tax State: ${place.state}` : ""}
Employees: ${active.length}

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

    await finishMonth(companyId, "payroll", month, vaultDoc.id);
    claimed = null;

    // Append immutable SHA-256 audit entry
    await appendAuditEntry({
      actor: g.ctx.actor,
      action: "PAYROLL_ESTIMATED",
      resourceType: "payroll_run",
      resourceId: vaultDoc.id,
      summary: `Estimated ${payMonth} payroll (₹${totalGross.toLocaleString("en-IN")} across ${active.length} employees) and saved the register`,
      metadata: {
        payMonth,
        headcount: active.length,
        totalGross,
        totalNet,
        totalDeductions,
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
        estimate: true,
        vaultDoc,
      },
      { status: 201, headers: BILLING_NO_STORE_HEADERS },
    );
  } catch (err) {
    if (claimed) await freeMonth(claimed.companyId, "payroll", claimed.month).catch(() => {});
    return NextResponse.json(
      { error: (logger.error("Failed to run monthly payroll", { error: err instanceof Error ? err.message : String(err) }), "Failed to run monthly payroll") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}
