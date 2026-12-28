import { claimMonth, finishMonth, monthLabel, thisMonth } from "@/lib/ops/payroll-month";
import { saveOnce } from "@/lib/save-once";
import { z } from "zod";
import { newHireSchema } from "@/lib/ops/input";
import { NextResponse } from "next/server";
import { refuseFields, readJson } from "@/lib/access/http";
import { logger } from "@/lib/logger";
import { requireOpsAccess, requireOpsRecordAccess } from "@/lib/access/ops-guard";
import { canUseArea, type OpsArea } from "@/lib/access/rbac";
import { BILLING_NO_STORE_HEADERS, enforceBillingMutationGuard } from "@/lib/billing/core";
import {
  createFinanceTransaction,
  createHrEmployee,
  createOpsDocument,
  getLetterhead,
  listFinanceTransactions,
  listHrEmployees,
  markCommissionPaid,
} from "@/lib/ops/store";
import {
  createInvoice,
  listContractors,
} from "@/lib/ops/extended-store";
import { opsCompanyHasBooks } from "@/lib/books/ops";
import { DOC_TEMPLATES, fmtMoney } from "@/lib/ops/templates";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

/** The areas each workflow reads from and writes to. */
const WORKFLOW_AREAS: Record<string, OpsArea[]> = {
  new_hire_autopilot: ["hr", "secretarial"],
  intercompany_ip_shield: ["hr", "finance", "legal"],
  month_end_close: ["hr", "finance", "secretarial"],
  diligence_autofix: ["hr", "finance", "legal", "secretarial"],
};

export async function POST(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status, headers: BILLING_NO_STORE_HEADERS });
  }

  try {
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const sent = z
      .object({ workflow: z.string().trim().max(60).optional(), companyId: z.string().max(100).optional(), payload: z.record(z.string(), z.coerce.string().max(4000)).optional() })
      .safeParse(read.body);
    if (!sent.success) return refuseFields(sent.error);
    const body = sent.data;
    const workflow = body.workflow;
    const g = await requireOpsAccess(req, "write", body.companyId ?? null);
    if (!g.ok) return g.response;
    if (workflow === "intercompany_ip_shield") {
      // This workflow also books an invoice on the India subsidiary, so the caller needs access to it too.
      const sub = await requireOpsAccess(req, "write", "mldynamic");
      if (!sub.ok) return sub.response;
    }
    if ((WORKFLOW_AREAS[workflow ?? ""] ?? []).some((area) => !canUseArea(g.ctx.permissions, area, "write"))) {
      return NextResponse.json({ error: "This workflow uses areas your role can't change.", code: "forbidden" }, { status: 403, headers: BILLING_NO_STORE_HEADERS });
    }
    return await saveOnce(req, g.ctx.userId, "automation", read.body, async () => {
      const company = await getLetterhead(g.ctx.companyId);
      const isUs = company.jurisdiction === "US";
      const steps: Array<{ label: string; detail: string; href?: string }> = [];

      if (workflow === "new_hire_autopilot") {
        const fullName = body.payload?.fullName?.trim() || (isUs ? "Maya Lin" : "Kavya Subramanian");
        const designation = body.payload?.designation?.trim() || "Staff Software Engineer";
        const department = body.payload?.department?.trim() || "Engineering";
        const amounts = newHireSchema.safeParse({ annualComp: body.payload?.annualComp || undefined, esopOptions: body.payload?.esopOptions || undefined });
        if (!amounts.success) return refuseFields(amounts.error);
        const annualComp = amounts.data.annualComp ?? (isUs ? 185000 : 2600000);
        const esopOptions = amounts.data.esopOptions ?? (isUs ? 90000 : 25000);
        const email = `${fullName.toLowerCase().replace(/[^a-z0-9]+/g, ".")}@${company.domain || "company.com"}`;

        // 1. Onboard employee into HR roster
        const emp = await createHrEmployee({
          companyId: company.id,
          fullName,
          email,
          department,
          designation,
          portalRole: "Employee",
          annualCtcInr: annualComp,
          esopOptions,
          joiningDate: new Date().toISOString().slice(0, 10),
          status: "onboarding",
        });
        steps.push({
          label: "Onboarded into HR & Payroll",
          detail: `${emp.fullName} (${emp.employeeCode}) · ${fmtMoney(annualComp, company.currency)}/yr`,
          href: `/hr?company=${company.id}`,
        });

        // 2. Generate & archive watermarked Offer Letter
        const offerTpl = DOC_TEMPLATES.find((t) => t.id === (isUs ? "hr-us-offer-letter" : "hr-offer-letter"))!;
        const offerDoc = await createOpsDocument({
          companyId: company.id,
          category: "hr",
          docType: offerTpl.id,
          title: `${offerTpl.name} — ${fullName}`,
          counterparty: fullName,
          bodyText: offerTpl.render(company, {
            employeeName: fullName,
            designation,
            department,
            annualCtc: String(annualComp),
            esopOptions: String(esopOptions),
            joiningDate: emp.joiningDate,
          }),
          createdBy: "New-Hire Autopilot",
        });
        steps.push({
          label: "Generated Watermarked Offer Letter",
          detail: `Archived in Document Vault (${offerDoc.id})`,
          href: `/studio?company=${company.id}`,
        });

        // 3. Generate & archive ESOP / Equity Board Resolution
        const resTpl = DOC_TEMPLATES.find((t) => t.id === (isUs ? "cs-us-board-consent" : "cs-board-esop"))!;
        const resDoc = await createOpsDocument({
          companyId: company.id,
          category: "cs",
          docType: resTpl.id,
          title: `${resTpl.name} — ${fullName}`,
          counterparty: fullName,
          bodyText: resTpl.render(company, {
            grantee: fullName,
            options: String(esopOptions),
            actionTitle: `Equity Incentive Grant — ${fullName}`,
            details: `Approve grant of ${esopOptions.toLocaleString("en-US")} stock options to ${fullName} (${designation})`,
          }),
          createdBy: "New-Hire Autopilot",
        });
        steps.push({
          label: isUs ? "Drafted DGCL §141(f) Equity Consent" : "Drafted Form SH-6 ESOP Board Resolution",
          detail: `${esopOptions.toLocaleString("en-US")} options queued (${resDoc.id})`,
          href: `/studio?company=${company.id}`,
        });

        // 4. For US hires, auto-generate IRS Section 83(b) 30-Day Filing Packet
        if (isUs) {
          const b83Tpl = DOC_TEMPLATES.find((t) => t.id === "cs-us-83b-election")!;
          const b83Doc = await createOpsDocument({
            companyId: company.id,
            category: "cs",
            docType: b83Tpl.id,
            title: `IRS Section 83(b) 30-Day Packet — ${fullName}`,
            counterparty: fullName,
            bodyText: b83Tpl.render(company, {
              taxpayerName: fullName,
              shares: String(esopOptions),
              pricePerShare: "0.0001",
              transferDate: emp.joiningDate,
            }),
            createdBy: "New-Hire Autopilot",
          });
          steps.push({
            label: "Prepared IRS §83(b) 30-Day Election Packet",
            detail: `Strict 30-day USPS Certified Mail deadline locked (${b83Doc.id})`,
            href: `/studio?company=${company.id}`,
          });
        }

        await appendAuditEntry({
          actor: `${g.ctx.actor} via New-Hire Autopilot`,
          action: "AUTOMATION_NEW_HIRE_EXECUTED",
          resourceType: "automation",
          resourceId: emp.id,
          summary: `Zero-touch onboarding executed for ${fullName} (${company.companyName}): HR + Offer + Equity Resolution`,
          metadata: { companyId: company.id, empId: emp.id, offerDocId: offerDoc.id, resDocId: resDoc.id },
        }).catch(() => {});

        return NextResponse.json({ ok: true, workflow, steps }, { headers: BILLING_NO_STORE_HEADERS });
      }

      if (workflow === "intercompany_ip_shield") {
        const indiaEmps = await listHrEmployees("mldynamic");
        const indiaMonthlyPayroll = Math.round(
          indiaEmps.reduce((s, e) => s + e.annualCtcInr, 0) / 12,
        );
        const markupInr = Math.round(indiaMonthlyPayroll * 1.12);

        const icTpl = DOC_TEMPLATES.find((t) => t.id === "legal-intercompany-ip")!;
        const doc = await createOpsDocument({
          companyId: company.id,
          category: "legal",
          docType: icTpl.id,
          title: "Intercompany R&D & IP Assignment Agreement (Vidyuth Labs US ↔ ML Dynamic IN)",
          counterparty: "Vidyuth Labs, Inc. / ML Dynamic Solutions Pvt Ltd",
          bodyText: icTpl.render(company, {
            usParent: "Vidyuth Labs, Inc.",
            indiaSub: "ML Dynamic Solutions Private Limited",
            markupPct: "12",
          }),
          createdBy: "Transfer Pricing Autopilot",
        });
        steps.push({
          label: "Generated US ↔ India Intercompany IP Agreement",
          detail: `Arm's-length Cost-Plus 12% IP routing archived (${doc.id})`,
          href: `/studio?company=${company.id}`,
        });

        const inv = await createInvoice({
          companyId: "mldynamic",
          clientName: "Vidyuth Labs, Inc. (US Parent)",
          clientTaxId: "EIN 88-4192750 · Export of Services (LUT 0% GST)",
          description: `Monthly R&D Services Reimbursement (India Payroll ₹${indiaMonthlyPayroll.toLocaleString("en-IN")} + 12% Arm's-Length Markup)`,
          subtotal: markupInr,
          taxRatePct: 0,
          dueDate: new Date(Date.now() + 15 * 86400_000).toISOString().slice(0, 10),
        });
        steps.push({
          label: "Issued FEMA / LUT Zero-Rated Export Invoice",
          detail: `${inv.invoiceNumber} · ₹${inv.totalAmount.toLocaleString("en-IN")} (0% GST Export LUT)`,
          href: "/invoices?company=mldynamic",
        });

        await appendAuditEntry({
          actor: g.ctx.actor,
          action: "AUTOMATION_INTERCOMPANY_EXECUTED",
          resourceType: "automation",
          resourceId: inv.id,
          summary: `Executed US↔India Transfer Pricing & IP Shield: ₹${inv.totalAmount.toLocaleString("en-IN")} export invoice + IP deed`,
          metadata: { docId: doc.id, invoiceId: inv.id, indiaMonthlyPayroll, markupInr },
        }).catch(() => {});

        return NextResponse.json({ ok: true, workflow, steps }, { headers: BILLING_NO_STORE_HEADERS });
      }

      if (workflow === "month_end_close") {
        // It works a profit out of the old Finance page, which stops growing once the accounts are kept in Books.
        if (await opsCompanyHasBooks(company.id)) {
          return NextResponse.json(
            { error: "This company's accounts are kept in Books, so the old month-end close no longer runs for it. See Books for its figures." },
            { status: 409, headers: BILLING_NO_STORE_HEADERS },
          );
        }
        const month = thisMonth();
        if (!(await claimMonth(company.id, "close", month))) {
          return NextResponse.json({ error: `${monthLabel(month)} is already closed. Its packet is in your documents.` }, { status: 409, headers: BILLING_NO_STORE_HEADERS });
        }
        const emps = await listHrEmployees(company.id);
        const grossPayroll = Math.round(emps.reduce((s, e) => s + e.annualCtcInr, 0) / 12);
        const payMonth = new Date().toLocaleDateString("en-IN", { month: "long", year: "numeric" });

        // 1. Post Payroll Pay-Out
        const payTx = await createFinanceTransaction({
          companyId: company.id,
          txType: "pay_out",
          category: "Payroll",
          partyName: `Autonomous Month-End Payroll (${payMonth})`,
          description: `${emps.length} employees · Automated month-end close`,
          amountInr: grossPayroll,
          txDate: new Date().toISOString().slice(0, 10),
          referenceNo: `CLOSE-${new Date().toISOString().slice(0, 7)}`,
        });
        steps.push({
          label: "Posted Monthly Payroll to Finance",
          detail: `${fmtMoney(grossPayroll, company.currency)} across ${emps.length} team members (${payTx.referenceNo})`,
          href: `/finance?company=${company.id}`,
        });

        // 2. Settle all pending partner commissions
        const allTxBefore = await listFinanceTransactions(company.id);
        const pendingComms = allTxBefore.filter((t) => t.commissionStatus === "pending");
        let settledTotal = 0;
        for (const pc of pendingComms) {
          const res = await markCommissionPaid(pc.id);
          if (res) settledTotal += res.amountInr;
        }
        steps.push({
          label: "Swept & Settled Pending Commissions",
          detail:
            pendingComms.length > 0
              ? `Settled ${pendingComms.length} partner commission(s) totaling ${fmtMoney(settledTotal, company.currency)}`
              : "All partner commissions already settled",
          href: `/finance?company=${company.id}`,
        });

        // 3. Recompute Net Profit & Archive Board CFO Packet
        const updatedTx = await listFinanceTransactions(company.id);
        const totalIn = updatedTx.filter((t) => t.txType === "pay_in").reduce((s, t) => s + t.amountInr, 0);
        const totalOut = updatedTx.filter((t) => t.txType === "pay_out").reduce((s, t) => s + t.amountInr, 0);
        const netProfit = totalIn - totalOut;
        const margin = totalIn > 0 ? ((netProfit / totalIn) * 100).toFixed(1) : "0.0";

        const cfoDoc = await createOpsDocument({
          companyId: company.id,
          category: "cs",
          docType: "cfo-month-end-packet",
          title: `Board CFO Month-End Close Packet — ${payMonth}`,
          counterparty: `${company.companyName} Board of Directors`,
          bodyText: `BOARD OF DIRECTORS — MONTH-END FINANCIAL CLOSE SUMMARY (${payMonth.toUpperCase()})
Entity: ${company.companyName} (${company.jurisdiction} · ${company.currency})

1. TREASURY & OPERATING PROFITABILITY
   • Total Collected Pay-In:   ${fmtMoney(totalIn, company.currency)}
   • Total Disbursed Pay-Out:  ${fmtMoney(totalOut, company.currency)}
   • Net Operating Profit:     ${fmtMoney(netProfit, company.currency)}
   • Operating Margin:         ${margin}%

2. AUTOMATED CLOSE ACTIONS EXECUTED
   • Monthly Payroll Disbursed: ${fmtMoney(grossPayroll, company.currency)} (${emps.length} active employees)
   • Partner Commissions Swept: ${fmtMoney(settledTotal, company.currency)} (${pendingComms.length} payout(s))

Generated & hash-chained by Stakethread Autonomous Close Engine.`,
          createdBy: "Month-End Close Engine",
        });
        await finishMonth(company.id, "close", month, cfoDoc.id);
        steps.push({
          label: "Archived Board CFO Packet on Letterhead",
          detail: `Net Profit ${fmtMoney(netProfit, company.currency)} (${margin}% margin) · ${cfoDoc.id}`,
          href: `/studio?company=${company.id}`,
        });

        await appendAuditEntry({
          actor: `${g.ctx.actor} via Month-End Close Engine`,
          action: "AUTOMATION_MONTH_END_CLOSE",
          resourceType: "automation",
          resourceId: cfoDoc.id,
          summary: `Closed ${payMonth} for ${company.companyName}: Net Profit ${fmtMoney(netProfit, company.currency)} (${margin}%)`,
          metadata: { companyId: company.id, totalIn, totalOut, netProfit, cfoDocId: cfoDoc.id },
        }).catch(() => {});

        return NextResponse.json({ ok: true, workflow, steps }, { headers: BILLING_NO_STORE_HEADERS });
      }

      if (workflow === "diligence_autofix") {
        const contractors = await listContractors(company.id);
        const missingIp = contractors.filter((c) => !c.ipAssigned);

        if (missingIp.length > 0) {
          const piiaTpl = DOC_TEMPLATES.find((t) => t.id === "legal-consultant-ip")!;
          for (const c of missingIp) {
            const doc = await createOpsDocument({
              companyId: company.id,
              category: "legal",
              docType: piiaTpl.id,
              title: `Remediation PIIA & IP Assignment — ${c.fullName}`,
              counterparty: c.fullName,
              bodyText: piiaTpl.render(company, {
                consultant: c.fullName,
                deliverables: c.roleScope,
                feeInr: String(c.monthlyRate),
              }),
              createdBy: "Diligence Auto-Fixer",
            });
            steps.push({
              label: `Remedied Missing IP Clause (${c.fullName})`,
              detail: `Auto-drafted PIIA agreement (${doc.id})`,
              href: `/studio?company=${company.id}`,
            });
          }
        }

        const policyTpl = DOC_TEMPLATES.find((t) => t.id === (isUs ? "cs-us-83b-election" : "hr-posh-policy"))!;
        const policyDoc = await createOpsDocument({
          companyId: company.id,
          category: policyTpl.category,
          docType: policyTpl.id,
          title: isUs ? "US 83(b) & 409A Diligence Verification Packet" : "POSH Act 2013 Mandatory ICC Charter",
          counterparty: company.companyName,
          bodyText: policyTpl.render(company, {}),
          createdBy: "Diligence Auto-Fixer",
        });
        steps.push({
          label: isUs ? "Generated 83(b) Diligence Packet" : "Generated Mandatory POSH Act ICC Charter",
          detail: `Archived for investor data room (${policyDoc.id})`,
          href: `/studio?company=${company.id}`,
        });

        await appendAuditEntry({
          actor: `${g.ctx.actor} via Diligence Auto-Fixer`,
          action: "AUTOMATION_DILIGENCE_AUTOFIX",
          resourceType: "automation",
          resourceId: policyDoc.id,
          summary: `Auto-remediated ${steps.length} due-diligence gap(s) for ${company.companyName}`,
          metadata: { companyId: company.id, remediatedCount: steps.length },
        }).catch(() => {});

        return NextResponse.json({ ok: true, workflow, steps }, { headers: BILLING_NO_STORE_HEADERS });
      }

      return NextResponse.json(
        { error: "Unknown automation workflow." },
        { status: 400, headers: BILLING_NO_STORE_HEADERS },
      );
    });
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Automation execution failed.", { error: err instanceof Error ? err.message : String(err) }), "Automation execution failed.") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}
