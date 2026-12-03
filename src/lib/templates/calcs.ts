/**
 * Calculators behind payroll documents. A template whose header has `"calc": "salary" | "payslip" | "fnf"`
 * gets computed values (tables, totals, due dates) added to its render context, plus warnings that the
 * document screen shows next to the draft. All the maths lives in src/lib/payroll.
 */
import {
  buildPayslip,
  buildSalaryStructure,
  fullAndFinal,
  fnfText,
  payslipText,
  salaryAnnexureText,
  type PfMode,
  type SalaryInput,
} from "@/lib/payroll/india";
import { INCOME_TAX, RULES_CHECKED_ON } from "@/lib/payroll/india-rules";
import { formatLongDate, lookup, parseAmount, rupeesInWords, type RenderContext, type TemplateDef } from "./engine";

export interface CalcOutput {
  values: Record<string, unknown>;
  warnings: string[];
}

const num = (v: string | undefined, fallback = 0) => {
  const n = parseAmount(v ?? "");
  return n === null ? fallback : n;
};
const on = (v: string | undefined, dflt = true) => {
  const s = (v ?? "").trim().toLowerCase();
  if (!s) return dflt;
  return !["no", "false", "0", "off"].includes(s);
};
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

export function pfModeFrom(label: string | undefined): PfMode {
  const s = (label ?? "").toLowerCase();
  if (s.includes("full")) return "actual";
  if (s.includes("not covered") || s.includes("excluded")) return "none";
  return "ceiling";
}

export function salaryInputFrom(values: Record<string, string>, ctx: RenderContext): SalaryInput {
  return {
    annualCtc: num(values.ctc ?? values.newCtc),
    variablePct: num(values.variablePct),
    basicPct: num(values.basicPct, 50) || 50,
    city: values.location || lookup(ctx, "company.city"),
    state: values.workState || lookup(ctx, "company.state"),
    pfMode: pfModeFrom(values.pfMode),
    esiCovered: on(values.esiCovered, true),
    gratuityInCtc: on(values.gratuityInCtc, true),
    ltaAnnual: num(values.ltaAnnual),
    employerNpsPct: num(values.employerNpsPct),
    statutoryBonus: on(values.statutoryBonus, false),
    regime: /old/i.test(values.taxRegime ?? "") ? "old" : "new",
  };
}

export function runTemplateCalc(tpl: Pick<TemplateDef, "calc">, values: Record<string, string>, ctx: RenderContext): CalcOutput {
  if (!tpl.calc) return { values: {}, warnings: [] };
  const input = salaryInputFrom(values, ctx);
  if (!input.annualCtc) return { values: {}, warnings: ["Enter the annual CTC to build the salary table."] };
  const s = buildSalaryStructure(input);
  const base = {
    rulesCheckedOn: formatLongDate(RULES_CHECKED_ON),
    taxYear: INCOME_TAX.taxYear,
  };

  if (tpl.calc === "salary") {
    return {
      values: {
        salary: {
          ...base,
          annexure: salaryAnnexureText(s),
          grossMonthly: inr(s.fixedGrossMonthly),
          grossAnnual: inr(s.fixedGrossAnnual),
          netMonthly: inr(s.netMonthly),
          variable: s.variableAnnual ? inr(s.variableAnnual) : "",
          ctc: inr(s.ctcAnnual),
          pfLine:
            input.pfMode === "none"
              ? "You are not enrolled in provident fund because the Company is not covered by the EPF Act or you are an excluded employee; this will be reviewed if your status changes."
              : `Provident fund is deducted at 12% of ${input.pfMode === "actual" ? "your basic salary" : "your basic salary up to the statutory wage ceiling (currently ₹25,000 a month)"}, and the Company contributes an equal amount.`,
          esiLine: s.esiApplicable
            ? "You are covered under the Employees' State Insurance scheme; 0.75% of gross wages is deducted and the Company contributes 3.25%."
            : "",
        },
      },
      warnings: s.warnings,
    };
  }

  if (tpl.calc === "payslip") {
    const period = /^(\d{4})-(\d{2})/.exec(values.payPeriod ?? "");
    const year = period ? Number(period[1]) : new Date().getFullYear();
    const month = period ? Number(period[2]) : new Date().getMonth() + 1;
    const ps = buildPayslip({
      structure: s,
      month,
      year,
      lopDays: num(values.lopDays),
      arrears: num(values.arrears),
      otherEarnings: num(values.otherEarnings),
      otherDeductions: num(values.otherDeductions),
      tds: (values.tds ?? "").trim() ? num(values.tds) : undefined,
      pt: (values.ptOverride ?? "").trim() ? num(values.ptOverride) : undefined,
      female: /female|woman/i.test(values.gender ?? ""),
    });
    const employer = ps.employerContributions.length
      ? ["| Employer contributions (not deducted from pay) | Amount |", "|---|---:|", ...ps.employerContributions.map((c) => `| ${c.label} | ${inr(c.amount)} |`)].join("\n")
      : "";
    return {
      values: {
        payslip: {
          ...base,
          period: ps.periodLabel,
          days: String(ps.daysInPeriod),
          paidDays: String(ps.paidDays),
          lopDays: String(ps.lopDays),
          table: payslipText(ps),
          employerTable: employer,
          gross: inr(ps.gross),
          deductions: inr(ps.totalDeductions),
          net: inr(ps.net),
          netWords: rupeesInWords(ps.net),
          tdsEstimated: (values.tds ?? "").trim() ? "" : "yes",
        },
      },
      warnings: [...s.warnings, ...ps.warnings],
    };
  }

  // Full and final settlement.
  const basic = s.earnings.find((e) => e.key === "basic")?.monthly ?? 0;
  const sep = (values.separation ?? "").toLowerCase();
  const r = fullAndFinal({
    monthlyGross: s.fixedGrossMonthly,
    monthlyBasic: basic,
    joiningDate: values.joiningDate ?? "",
    lastWorkingDay: values.lastDay ?? "",
    unpaidDays: num(values.unpaidDays),
    leaveDaysToEncash: num(values.leaveDays),
    leaveBasis: /gross/i.test(values.leaveBasis ?? "") ? "gross30" : /30/.test(values.leaveBasis ?? "") ? "basic30" : "basic26",
    noticeDaysRequired: num(values.noticeRequired),
    noticeDaysServed: num(values.noticeServed),
    separation: sep.includes("terminat") ? "termination" : sep.includes("retire") ? "retirement" : sep.includes("death") ? "death" : sep.includes("contract") ? "end-of-contract" : "resignation",
    recoverShortNotice: on(values.recoverShortNotice, false),
    fixedTerm: on(values.fixedTerm, false),
    bonusDue: num(values.bonusDue),
    otherEarnings: num(values.otherEarnings),
    otherRecoveries: num(values.otherRecoveries),
    tds: num(values.tds),
  });
  return {
    values: {
      fnf: {
        ...base,
        table: fnfText(r),
        net: inr(Math.abs(r.net)),
        netWords: rupeesInWords(Math.abs(r.net)),
        recoverable: r.net < 0 ? "yes" : "",
        wagesDueBy: r.wagesDueBy,
        gratuityDueBy: r.gratuityDueBy,
        gratuityLine: r.gratuity.eligible ? `Gratuity: ${r.gratuity.reason}.` : `Gratuity: not payable. ${r.gratuity.reason}`,
      },
    },
    warnings: r.warnings,
  };
}
