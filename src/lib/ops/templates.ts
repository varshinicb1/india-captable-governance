import type { CompanyJurisdiction, CompanyLetterhead, OpsDocCategory } from "./store";
import { buildPayslip, buildSalaryStructure, payslipText, salaryAnnexureText } from "@/lib/payroll/india";
import { cityFromAddress, stateFromAddress } from "@/lib/templates/context";
import { rupeesInWords } from "@/lib/templates/engine";

/** City for courts / arbitration seat: the company's own registered office, never a hard-coded city. */
function seatCity(lh: CompanyLetterhead): string {
  return cityFromAddress(lh.registeredAddress) || "the city of the Company's registered office";
}

function where(lh: CompanyLetterhead) {
  return { state: stateFromAddress(lh.registeredAddress), city: cityFromAddress(lh.registeredAddress) };
}

export type TemplateJurisdiction = CompanyJurisdiction | "BOTH";

export interface DocTemplateDef {
  id: string;
  category: OpsDocCategory;
  jurisdiction: TemplateJurisdiction;
  complianceTag: string;
  name: string;
  summary: string;
  fields: Array<{ key: string; label: string; placeholder: string; defaultValue?: string }>;
  render: (lh: CompanyLetterhead, values: Record<string, string>) => string;
}

function fmtDate(d?: string): string {
  if (d?.trim()) return d.trim();
  return new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });
}

export function fmtMoney(amount: number, currency: string = "INR"): string {
  if (currency === "USD") return `$${Math.round(amount).toLocaleString("en-US")}`;
  if (currency === "INR" || !/^[A-Z]{3}$/.test(currency)) return `₹${Math.round(amount).toLocaleString("en-IN")}`;
  return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 0 }).format(Math.round(amount));
}

/**
 * Monthly Indian payroll for one employee from annual CTC, using the cited rules in src/lib/payroll
 * (PF on the ₹25,000 ceiling since 17 Sep 2026, ESI, State profession tax, new-regime TDS estimate).
 * `state`/`city` default to the company's registered office.
 */
export function computeIndianMonthlyPayroll(annualCtcInr: number, where: { state?: string; city?: string } = {}) {
  const s = buildSalaryStructure({ annualCtc: annualCtcInr, state: where.state, city: where.city });
  const pick = (list: typeof s.earnings, key: string) => list.find((l) => l.key === key)?.monthly ?? 0;
  const employeePf = pick(s.deductions, "employeePf");
  const employeeEsi = pick(s.deductions, "employeeEsi");
  const profTax = pick(s.deductions, "pt");
  const estTds = pick(s.deductions, "tds");
  const totalDeductions = employeePf + employeeEsi + profTax + estTds;
  return {
    monthlyGross: s.fixedGrossMonthly,
    basic: pick(s.earnings, "basic"),
    hra: pick(s.earnings, "hra"),
    specialAllowance: pick(s.earnings, "special"),
    employeePf,
    employeeEsi,
    profTax,
    estTds,
    employerPf: pick(s.employer, "employerPf"),
    employerEsi: pick(s.employer, "employerEsi"),
    totalDeductions,
    netPay: s.fixedGrossMonthly - totalDeductions,
    structure: s,
  };
}

/** Rough US illustration only (flat rates). Real US payroll needs W-4 withholding tables and state rules. */
export function computeUsMonthlyPayroll(annualSalaryUsd: number) {
  const monthlyGross = Math.round(annualSalaryUsd / 12);
  const federalTax = Math.round(monthlyGross * 0.18);
  const fica = Math.round(monthlyGross * 0.0765);
  const stateTax = Math.round(monthlyGross * 0.05);
  const k401 = Math.round(monthlyGross * 0.04);
  const totalDeductions = federalTax + fica + stateTax + k401;
  const netPay = Math.max(0, monthlyGross - totalDeductions);
  return { monthlyGross, federalTax, fica, stateTax, k401, totalDeductions, netPay };
}

export const DOC_TEMPLATES: DocTemplateDef[] = [
  // ==================== HR & EMPLOYMENT (8 TEMPLATES: INDIA & USA) ====================
  {
    id: "hr-offer-letter",
    category: "hr",
    jurisdiction: "IN",
    complianceTag: "OSH Code s.6 · PF ₹25,000 ceiling · Annexure A",
    name: "Employment Offer Letter with Salary Structure (India)",
    summary: "Offer letter with a real CTC breakup (Annexure A): basic at 50%, HRA by city, PF on the ₹25,000 ceiling, ESI, gratuity, State profession tax and a new-regime TDS estimate.",
    fields: [
      { key: "employeeName", label: "Candidate full name", placeholder: "Rohan Kulkarni", defaultValue: "" },
      { key: "designation", label: "Designation", placeholder: "Senior Full-Stack Engineer", defaultValue: "" },
      { key: "department", label: "Department", placeholder: "Engineering", defaultValue: "" },
      { key: "annualCtc", label: "Annual CTC (INR)", placeholder: "2200000", defaultValue: "1200000" },
      { key: "esopOptions", label: "Stock options (0 if none)", placeholder: "0", defaultValue: "0" },
      { key: "joiningDate", label: "Joining date", placeholder: "5 January 2027", defaultValue: "" },
      { key: "probationMonths", label: "Probation (months)", placeholder: "3", defaultValue: "3" },
    ],
    render: (lh, v) => {
      const ctc = Number(v.annualCtc || 0);
      const s = buildSalaryStructure({ annualCtc: ctc, ...where(lh) });
      const esop = Number(v.esopOptions || 0);
      return `Date: ${fmtDate()}
Place: ${seatCity(lh)}

${v.employeeName || "[[blank:Candidate name]]"}

**Subject: Offer of employment as ${v.designation || "[[blank:Designation]]"}**

Dear ${v.employeeName || "[[blank:Candidate name]]"},

We are pleased to offer you employment with ${lh.companyName} (the "Company") as ${v.designation || "[[blank:Designation]]"}${v.department ? ` in the ${v.department} team` : ""}, joining on ${v.joiningDate || "[[blank:Joining date]]"}.

**1. Cost to company.** Your annual CTC is ₹${s.ctcAnnual.toLocaleString("en-IN")} (${rupeesInWords(s.ctcAnnual)}). Your fixed gross salary is ₹${s.fixedGrossMonthly.toLocaleString("en-IN")} a month. The structure, the employer contributions inside CTC and the estimated deductions are in Annexure A.

**2. Statutory benefits.** Provident fund is deducted at 12% of basic up to the wage ceiling (₹25,000 a month since 17 September 2026) and the Company contributes an equal amount.${s.esiApplicable ? " You are covered by ESI (0.75% deducted, 3.25% paid by the Company)." : ""} Gratuity is payable as the law requires. Income tax is deducted under section 392 of the Income-tax Act, 2025.
${esop ? `
**3. Stock options.** Subject to approval by the Board under the Company's ESOP plan approved by the shareholders by special resolution, you will be granted ${esop.toLocaleString("en-IN")} options. Vesting (no earlier than one year from grant), exercise price and exit terms will be in your grant letter and the plan.
` : ""}
**${esop ? 4 : 3}. Probation.** ${v.probationMonths || 3} months. Your appointment letter, issued on joining as the OSH Code requires, will set out duties, hours, leave, notice and policies.

**Conditions.** Satisfactory verification of your identity, education and past employment (which you consent to by accepting, under the Digital Personal Data Protection Act, 2023), genuine documents, and no obligation that prevents you from joining. You will sign the Company's Confidentiality and Invention Assignment Agreement on joining.

Please sign a copy to accept.

[[sign:${lh.signatoryName}|${lh.signatoryTitle || "Director"}]]

Enclosure: Annexure A

${salaryAnnexureText(s)}`;
    },
  },

  {
    id: "hr-us-offer-letter",
    category: "hr",
    jurisdiction: "US",
    complianceTag: "US At-Will · 409A · PIIA",
    name: "At-Will Employment Offer Letter (USA)",
    summary: "Silicon Valley / Delaware C-Corp offer letter with USD salary, ISO/NSO equity grant, 83(b) reminder & at-will clause.",
    fields: [
      { key: "employeeName", label: "Candidate Full Name", placeholder: "Elena Vance", defaultValue: "Elena Vance" },
      { key: "designation", label: "Title", placeholder: "Principal Systems Architect", defaultValue: "Principal Systems Architect" },
      { key: "annualCtc", label: "Annual Base Salary (USD)", placeholder: "175000", defaultValue: "175000" },
      { key: "esopOptions", label: "Stock Options (ISO/NSO)", placeholder: "125000", defaultValue: "125000" },
      { key: "joiningDate", label: "Start Date", placeholder: "December 1, 2026", defaultValue: "December 1, 2026" },
    ],
    render: (lh, v) => {
      const sal = Number(v.annualCtc || 175000);
      return `Date: ${fmtDate()}
To: ${v.employeeName || "Candidate Name"}

RE: OFFER OF AT-WILL EMPLOYMENT — ${v.designation || "Role"}

Dear ${v.employeeName || "Candidate"},

${lh.companyName} (the "Company") is pleased to offer you full-time, exempt employment as ${v.designation || "Team Member"}, reporting to the Chief Executive Officer, with an anticipated start date of ${v.joiningDate || fmtDate()}.

1. BASE COMPENSATION & PAYROLL
   Your starting base salary will be $${sal.toLocaleString("en-US")} per year (approx. $${Math.round(sal / 12).toLocaleString("en-US")}/month), payable semi-monthly in accordance with the Company's standard US payroll practices and subject to applicable Federal, State, and FICA withholdings.

2. EQUITY INCENTIVE GRANT (409A)
   Subject to approval by the Board of Directors, the Company will recommend granting you an option to purchase ${Number(v.esopOptions || 0).toLocaleString("en-US")} shares of Common Stock at an exercise price equal to Fair Market Value (FMV) as determined by the Company's latest IRC Section 409A valuation. Vesting: 48 months with a 12-month cliff (25% at Month 12, 1/48th monthly thereafter).
   [Important Tax Notice: If early exercise is permitted, an IRS Section 83(b) election must be postmarked within 30 calendar days of purchase.]

3. AT-WILL EMPLOYMENT & PIIA
   Your employment with ${lh.companyName} is "at-will," meaning either you or the Company may terminate the relationship at any time, with or without cause. This offer is contingent upon executing the Company's Proprietary Information and Inventions Assignment Agreement (PIIA) and Form I-9 work authorization verification.

Sincerely,
${lh.signatoryName || "Chief Executive Officer"} · ${lh.signatoryTitle || "Director & President"}
${lh.companyName}`;
    },
  },
  {
    id: "hr-payslip",
    category: "hr",
    jurisdiction: "IN",
    complianceTag: "Code on Wages · EPF · ESI · State PT · s.392 TDS",
    name: "Monthly Wage Slip (India)",
    summary: "Wage slip with paid days and loss of pay, PF on the ₹25,000 ceiling, ESI where applicable, profession tax for the company's State, TDS (actual or estimated) and net pay in words.",
    fields: [
      { key: "employeeName", label: "Employee name", placeholder: "Priya Nair", defaultValue: "" },
      { key: "empCode", label: "Employee code", placeholder: "EMP-002", defaultValue: "" },
      { key: "designation", label: "Designation", placeholder: "Head of People Operations", defaultValue: "" },
      { key: "uan", label: "UAN", placeholder: "100012345678", defaultValue: "" },
      { key: "pan", label: "PAN", placeholder: "ABCPN1234K", defaultValue: "" },
      { key: "payMonth", label: "Pay month (YYYY-MM)", placeholder: "2026-11", defaultValue: "" },
      { key: "annualCtc", label: "Annual CTC (INR)", placeholder: "1800000", defaultValue: "" },
      { key: "lopDays", label: "Loss-of-pay days", placeholder: "0", defaultValue: "0" },
      { key: "tds", label: "Actual TDS (blank = estimate)", placeholder: "", defaultValue: "" },
    ],
    render: (lh, v) => {
      const s = buildSalaryStructure({ annualCtc: Number(v.annualCtc || 0), ...where(lh) });
      const m = /^(\d{4})-(\d{1,2})/.exec(v.payMonth || "");
      const now = new Date();
      const ps = buildPayslip({
        structure: s,
        year: m ? Number(m[1]) : now.getFullYear(),
        month: m ? Number(m[2]) : now.getMonth() + 1,
        lopDays: Number(v.lopDays || 0),
        tds: v.tds?.trim() ? Number(v.tds) : undefined,
      });
      return `**Wage slip for ${ps.periodLabel}**
${lh.companyName}${lh.registeredAddress ? `, ${lh.registeredAddress}` : ""}

| Employee | ${v.employeeName || "[[blank:Employee name]]"} | Employee code | ${v.empCode || "[[blank:Employee code]]"} |
|---|---|---|---|
| Designation | ${v.designation || "[[blank:Designation]]"} | UAN | ${v.uan || "[[blank:UAN]]"} |
| PAN | ${v.pan || "[[blank:PAN]]"} | Paid days | ${ps.paidDays} of ${ps.daysInPeriod} (loss of pay ${ps.lopDays}) |

${payslipText(ps)}

**Net pay: ₹${ps.net.toLocaleString("en-IN")}** (${rupeesInWords(ps.net)})

${ps.employerContributions.length ? `Employer contributions (not deducted from pay): ${ps.employerContributions.map((c) => `${c.label} ₹${c.amount.toLocaleString("en-IN")}`).join("; ")}.\n\n` : ""}${v.tds?.trim() ? "Income tax deducted under section 392 of the Income-tax Act, 2025." : "Income tax is an estimate for tax year 2026-27 (new regime); the actual figure depends on the employee's declarations."} Computer-generated wage slip.`;
    },
  },

  {
    id: "hr-us-paystub",
    category: "hr",
    jurisdiction: "US",
    complianceTag: "US illustration (flat rates)",
    name: "US Monthly Paystub / Earnings Statement",
    summary: "US W-2 earnings statement showing Gross Pay, Federal Income Tax, FICA (SS + Medicare), State Tax & 401(k).",
    fields: [
      { key: "employeeName", label: "Employee Name", placeholder: "Elena Vance", defaultValue: "Elena Vance" },
      { key: "empCode", label: "Employee ID", placeholder: "VL-002", defaultValue: "VL-002" },
      { key: "designation", label: "Title", placeholder: "Principal Systems Architect", defaultValue: "Principal Systems Architect" },
      { key: "payMonth", label: "Pay Period", placeholder: "November 2026", defaultValue: "November 2026" },
      { key: "annualCtc", label: "Annual Salary (USD)", placeholder: "175000", defaultValue: "175000" },
    ],
    render: (lh, v) => {
      const pay = computeUsMonthlyPayroll(Number(v.annualCtc || 175000));
      return `EARNINGS STATEMENT (W-2 PAYSTUB) — ${(v.payMonth || "NOVEMBER 2026").toUpperCase()}

Employee:    ${v.employeeName || "Employee"} (${v.empCode || "VL-001"})
Title:       ${v.designation || "Role"}
Employer:    ${lh.companyName} (EIN: ${lh.gstin || "Pending"})
Pay Date:    ${fmtDate()}

EARNINGS (USD)                                  WITHHOLDINGS & DEDUCTIONS (USD)
----------------------------------------------  ----------------------------------------------
Regular Salary            $${pay.monthlyGross.toLocaleString("en-US").padStart(11)}    Federal Income Tax        $${pay.federalTax.toLocaleString("en-US").padStart(9)}
                                                FICA (SS + Medicare)      $${pay.fica.toLocaleString("en-US").padStart(9)}
                                                State Income Tax (Est.)   $${pay.stateTax.toLocaleString("en-US").padStart(9)}
                                                401(k) Pre-Tax Deferral   $${pay.k401.toLocaleString("en-US").padStart(9)}
----------------------------------------------  ----------------------------------------------
GROSS PAY                 $${pay.monthlyGross.toLocaleString("en-US").padStart(11)}    TOTAL WITHHOLDINGS        $${pay.totalDeductions.toLocaleString("en-US").padStart(9)}

NET DIRECT DEPOSIT (ACH): $${pay.netPay.toLocaleString("en-US")}

Illustration only: withholding uses flat rates, not IRS Publication 15-T tables, the employee's W-4, or state rules. Use a US payroll provider for real paystubs.`;
    },
  },
  {
    id: "hr-relieving-experience",
    category: "hr",
    jurisdiction: "IN",
    complianceTag: "Relieving · Experience · Code on Wages s.17(2)",
    name: "Relieving & Experience Certificate",
    summary: "Relieving letter and service certificate. States settlement status truthfully instead of always claiming it is complete.",
    fields: [
      { key: "employeeName", label: "Employee name", placeholder: "Siddharth Rao", defaultValue: "" },
      { key: "designation", label: "Last designation", placeholder: "Product Designer", defaultValue: "" },
      { key: "startDate", label: "Joining date", placeholder: "10 January 2025", defaultValue: "" },
      { key: "lastDay", label: "Last working day", placeholder: "28 November 2026", defaultValue: "" },
      { key: "fnfDone", label: "Full and final paid? (yes/no)", placeholder: "no", defaultValue: "no" },
    ],
    render: (lh, v) => {
      const done = /^y/i.test(v.fnfDone || "");
      return `Date: ${fmtDate()}

**TO WHOMSOEVER IT MAY CONCERN**

This is to certify that ${v.employeeName || "[[blank:Employee name]]"} was employed with ${lh.companyName} from ${v.startDate || "[[blank:Joining date]]"} to ${v.lastDay || "[[blank:Last working day]]"}, and last held the position of ${v.designation || "[[blank:Designation]]"}.

${v.employeeName || "The employee"} has been relieved of all duties with effect from the close of business on ${v.lastDay || "[[blank:Last working day]]"}. ${done ? "The full and final settlement has been paid." : "The full and final settlement will be paid as required by law; this letter is not conditional on it."}

We wish them well.

[[sign:${lh.signatoryName}|${lh.signatoryTitle || "Authorised Signatory"}]]`;
    },
  },

  {
    id: "hr-appraisal-increment",
    category: "hr",
    jurisdiction: "BOTH",
    complianceTag: "Compensation Revision",
    name: "Appraisal & Salary Increment Letter",
    summary: "Annual performance appraisal, title promotion, and revised compensation letter (INR/USD auto-formatted).",
    fields: [
      { key: "employeeName", label: "Employee Name", placeholder: "Rohan Kulkarni", defaultValue: "Rohan Kulkarni" },
      { key: "newDesignation", label: "Revised Designation", placeholder: "Staff Software Engineer", defaultValue: "Staff Software Engineer" },
      { key: "revisedComp", label: "Revised Annual Compensation", placeholder: "2600000", defaultValue: "2600000" },
      { key: "effectiveDate", label: "Effective Date", placeholder: "01 January 2027", defaultValue: "01 January 2027" },
    ],
    render: (lh, v) => `Date: ${fmtDate()}
To: ${v.employeeName || "Employee"}

SUBJECT: PERFORMANCE APPRAISAL & COMPENSATION REVISION

Dear ${v.employeeName || "Employee"},

In recognition of your outstanding contributions to ${lh.companyName}, we are pleased to inform you that your role and annual compensation have been revised effective ${v.effectiveDate || fmtDate()}:

• Revised Title / Designation: ${v.newDesignation || "Senior Team Member"}
• Revised Annual Compensation: ${fmtMoney(Number(v.revisedComp || 0), lh.currency)} per annum
${lh.currency === "USD" ? "" : `
The revised salary structure is in the annexure below.
`}
All other terms and conditions of your employment agreement remain unchanged. Thank you for helping build ${lh.companyName}.

[[sign:${lh.signatoryName}|${lh.signatoryTitle || "Authorised Signatory"}]]
${lh.currency === "USD" ? "" : `
${salaryAnnexureText(buildSalaryStructure({ annualCtc: Number(v.revisedComp || 0), ...where(lh) }), { heading: "**Annexure: Revised salary structure**" })}`}`,
  },
  {
    id: "hr-posh-policy",
    category: "hr",
    jurisdiction: "IN",
    complianceTag: "POSH Act 2013 s.4 (10+ employees)",
    name: "POSH Act Compliance & ICC Policy Notice (India)",
    summary: "Mandatory Prevention of Sexual Harassment (POSH) workplace policy & Internal Complaints Committee charter.",
    fields: [
      { key: "presidingOfficer", label: "Presiding Officer (Senior Woman)", placeholder: "Priya Nair", defaultValue: "Priya Nair" },
      { key: "externalMember", label: "External ICC Member (Legal/NGO)", placeholder: "Adv. Kavita Deshpande", defaultValue: "Adv. Kavita Deshpande" },
      { key: "iccEmail", label: "Confidential ICC Email", placeholder: "posh-icc@mldynamic.com", defaultValue: "posh-icc@mldynamic.com" },
    ],
    render: (lh, v) => `WORKPLACE POLICY AGAINST SEXUAL HARASSMENT (POSH ACT, 2013)
Effective Date: ${fmtDate()} · Entity: ${lh.companyName}

1. ZERO-TOLERANCE COMMITMENT
   In compliance with the Sexual Harassment of Women at Workplace (Prevention, Prohibition and Redressal) Act, 2013 ("POSH Act"), ${lh.companyName} maintains a strictly safe, dignified, and harassment-free workplace across all physical offices, remote workspaces, and offsites.

2. INTERNAL COMPLAINTS COMMITTEE (ICC)
   • Presiding Officer: ${v.presidingOfficer || "Presiding Officer"}
   • External Member:   ${v.externalMember || "External Legal/NGO Member"}
   • Confidential Reporting Channel: ${v.iccEmail || lh.email}

3. INQUIRY & TIMELINES
   A complaint is made in writing within 3 months of the incident (or the last incident), which the Committee may extend by a further 3 months for good reason (Section 9). The Committee completes its inquiry within 90 days (Section 11(4)), the employer acts on its report within 60 days (Section 13(4)), and the identity of the parties is kept confidential (Section 16).

4. ANNUAL REPORT
   The Committee prepares an annual report for the employer and the District Officer (Section 21), and the employer includes the number of cases in its annual report (Section 22). Companies also disclose POSH compliance in the Board's report under the Companies (Accounts) Rules, 2014.

5. COMPOSITION
   The Committee has a Presiding Officer who is a senior woman employee, at least two employees committed to the cause of women, and one external member from an NGO or person familiar with sexual harassment issues; at least half the members are women (Section 4). Members hold office for up to 3 years.

Issued by Order of the Board,
${lh.signatoryName || "Director"} · ${lh.companyName}`,
  },
  {
    id: "hr-internship-offer",
    category: "hr",
    jurisdiction: "BOTH",
    complianceTag: "Internship · Stipend · IP",
    name: "Internship Offer & Confidentiality Letter",
    summary: "Structured internship agreement with stipend, duration, mentorship & IP ownership.",
    fields: [
      { key: "internName", label: "Intern Full Name", placeholder: "Aditya Verma", defaultValue: "Aditya Verma" },
      { key: "role", label: "Internship Role", placeholder: "AI Engineering Intern", defaultValue: "AI Engineering Intern" },
      { key: "stipend", label: "Monthly Stipend", placeholder: "45000", defaultValue: "45000" },
      { key: "duration", label: "Duration", placeholder: "6 Months (Jan 2027 – Jun 2027)", defaultValue: "6 Months (Jan 2027 – Jun 2027)" },
    ],
    render: (lh, v) => `Date: ${fmtDate()}
To: ${v.internName || "Intern"}

SUBJECT: INTERNSHIP OFFER — ${(v.role || "Intern").toUpperCase()}

Dear ${v.internName || "Intern"},

We are delighted to invite you to join ${lh.companyName} as a ${v.role || "Engineering Intern"} for a duration of ${v.duration || "6 months"}.

1. STIPEND: You will receive a monthly stipend of ${fmtMoney(Number(v.stipend || 0), lh.currency)}, paid by the 7th of the following month. A stipend is taxable income and tax will be deducted at source where it applies. This is a training engagement, not employment, unless the Company issues you an appointment letter.
2. CONFIDENTIALITY & IP: You will keep the Company's information confidential. You assign to ${lh.companyName}, worldwide and for the full term of protection, all rights in code, research, datasets and work product you create for the internship (sections 18 and 19, Copyright Act, 1957), and will sign any document needed to record this.
3. COMPLETION CERTIFICATE: On completion you will receive an internship certificate. The Company may, at its discretion, consider you for a job offer; this letter is not a promise of employment.
4. ENDING THE INTERNSHIP: Either side may end the internship with 7 days' written notice.

[[sign:${lh.signatoryName}|${lh.signatoryTitle || "Authorised Signatory"}]]

Accepted: ______________________________ ${v.internName || "Intern"}  Date: __________`,
  },

  // ==================== COMPANY SECRETARY / CORPSEC (7 TEMPLATES: INDIA & USA) ====================
  {
    id: "cs-board-allotment",
    category: "cs",
    jurisdiction: "IN",
    complianceTag: "Companies Act s.23, s.42, s.62 · PAS-3 · SH-1",
    name: "Board Resolution — Allotment of Shares",
    summary: "Board resolution allotting shares after the money is received, with the right route (private placement, rights or preferential), PAS-3 timing and SH-1 within two months.",
    fields: [
      { key: "meetingDate", label: "Board meeting date", placeholder: "29 November 2026", defaultValue: "" },
      { key: "route", label: "Route (private placement / rights issue)", placeholder: "private placement", defaultValue: "private placement" },
      { key: "srDate", label: "Date of members' special resolution (private placement)", placeholder: "15 November 2026", defaultValue: "" },
      { key: "allottee", label: "Allottee name", placeholder: "Peak India Seed Fund I", defaultValue: "" },
      { key: "shareClass", label: "Class of shares", placeholder: "equity shares of ₹10 each", defaultValue: "equity shares of ₹10 each" },
      { key: "shareCount", label: "Number of shares", placeholder: "10000", defaultValue: "" },
      { key: "issuePrice", label: "Issue price per share (INR, incl. premium)", placeholder: "1250", defaultValue: "" },
    ],
    render: (lh, v) => {
      const n = Number(v.shareCount || 0);
      const price = Number(v.issuePrice || 0);
      const total = n * price;
      const rights = /right/i.test(v.route || "");
      return `**CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF ${lh.companyName.toUpperCase()} AT ITS MEETING HELD ON ${(v.meetingDate || "[[blank:Meeting date]]").toUpperCase()}**

**Allotment of ${v.shareClass || "shares"}**

"RESOLVED THAT pursuant to ${rights ? "Section 62(1)(a)" : "Sections 42 and 62(1)(c)"} of the Companies Act, 2013 read with the Companies (Prospectus and Allotment of Securities) Rules, 2014 and the Companies (Share Capital and Debentures) Rules, 2014${rights ? "" : `, the special resolution passed by the members on ${v.srDate || "[[blank:Special resolution date]]"} and the offer letter in Form PAS-4`}, and the application money of ₹${total.toLocaleString("en-IN")} having been received in the Company's separate bank account${rights ? "" : " opened for this offer"}, the Board allots ${n.toLocaleString("en-IN")} ${v.shareClass || "shares"} at ₹${price.toLocaleString("en-IN")} per share (including premium) aggregating ₹${total.toLocaleString("en-IN")} to ${v.allottee || "[[blank:Allottee]]"}.

RESOLVED FURTHER THAT any Director be authorised to file the return of allotment in Form PAS-3 with the Registrar of Companies within ${rights ? "30 days of allotment (Section 39(4))" : "15 days of allotment (Section 42(8))"}, to issue share certificates in Form SH-1 within two months of allotment (Section 56(4)(a)) after paying the stamp duty due, and to enter the allottee in the Register of Members in Form MGT-1."

Certified true copy
For ${lh.companyName} (CIN: ${lh.cin || "[[blank:CIN]]"})

[[sign:${lh.signatoryName}|${lh.signatoryTitle || "Director"}]]

Note: a preferential or private-placement issue needs a members' special resolution and, for a price above face value, a registered valuer's report (Rule 13). Money must be kept in a separate bank account until allotment and shares allotted within 60 days of receipt, or refunded (Section 42(6)). Allotment to a non-resident also needs FC-GPR on the FIRMS portal within 30 days. Have your Company Secretary check the full set before filing.`;
    },
  },
  {
    id: "cs-us-board-consent",
    category: "cs",
    jurisdiction: "US",
    complianceTag: "Delaware DGCL §141(f)",
    name: "Unanimous Written Consent of Board (Delaware DGCL)",
    summary: "US Delaware C-Corp Board Written Consent authorizing stock issuance, 409A option grants, or bank accounts.",
    fields: [
      { key: "actionTitle", label: "Corporate Action", placeholder: "Approval of 2026 Equity Incentive Plan & Option Grants", defaultValue: "Approval of 2026 Equity Incentive Plan & Option Grants" },
      { key: "details", label: "Resolution Summary", placeholder: "Grant 125,000 ISOs to Elena Vance at $0.42/share 409A FMV", defaultValue: "Grant 125,000 ISOs to Elena Vance at $0.42/share 409A FMV" },
      { key: "directors", label: "Signing Directors", placeholder: "Aarav Deshmukh (Sole Director)", defaultValue: "Aarav Deshmukh (Sole Director)" },
    ],
    render: (lh, v) => `ACTION BY UNANIMOUS WRITTEN CONSENT OF THE BOARD OF DIRECTORS OF
${lh.companyName.toUpperCase()}
(A Delaware Corporation · File #: ${lh.cin || "Pending"})

Effective Date: ${fmtDate()}

Pursuant to Section 141(f) of the Delaware General Corporation Law (DGCL) and the Bylaws of ${lh.companyName}, the undersigned, constituting all members of the Board of Directors, hereby adopt the following resolutions without a formal meeting:

1. ${(v.actionTitle || "CORPORATE APPROVAL").toUpperCase()}
   RESOLVED, that the Board hereby approves and authorizes: ${v.details || "the corporate action as presented to the Board"}.

2. OMNIBUS AUTHORIZATION
   RESOLVED FURTHER, that the officers of the Corporation are authorized and directed to execute all agreements, certificates, and filings necessary to carry out the foregoing resolutions.

IN WITNESS WHEREOF, the undersigned Directors execute this Unanimous Written Consent:
Director(s): ${v.directors || lh.signatoryName}

[Mandatory Notice: Review with qualified US corporate counsel prior to execution.]`,
  },
  {
    id: "cs-us-83b-election",
    category: "cs",
    jurisdiction: "US",
    complianceTag: "IRS §83(b) · STRICT 30-DAY WINDOW",
    name: "IRS Section 83(b) Election Letter & Filing Packet (USA)",
    summary: "Critical US founder/early-exercise IRS Section 83(b) election to lock in capital gains — must mail within 30 days!",
    fields: [
      { key: "taxpayerName", label: "Taxpayer / Founder Name", placeholder: "Aarav Deshmukh", defaultValue: "Aarav Deshmukh" },
      { key: "shares", label: "Number of Shares Purchased", placeholder: "1500000", defaultValue: "1500000" },
      { key: "pricePerShare", label: "Purchase Price per Share (USD)", placeholder: "0.0001", defaultValue: "0.0001" },
      { key: "transferDate", label: "Date of Stock Transfer", placeholder: "November 29, 2026", defaultValue: "November 29, 2026" },
    ],
    render: (lh, v) => {
      const total = Number(v.shares || 1500000) * Number(v.pricePerShare || 0.0001);
      return `ELECTION UNDER SECTION 83(b) OF THE INTERNAL REVENUE CODE OF 1986

*** CRITICAL DEADLINE: MUST BE POSTMARKED VIA USPS CERTIFIED MAIL TO THE IRS WITHIN 30 CALENDAR DAYS OF STOCK TRANSFER (${v.transferDate || fmtDate()}). NO EXTENSIONS ARE PERMITTED BY LAW. ***

1. Taxpayer Name: ${v.taxpayerName || "Founder Name"}
   Taxpayer SSN / ITIN: [INSERT SSN / ITIN PRIOR TO MAILING]
   Taxable Year: Calendar Year 2026

2. Property Subject to Election: ${Number(v.shares || 0).toLocaleString("en-US")} shares of Common Stock of ${lh.companyName} (EIN: ${lh.gstin || "Pending"}).

3. Date of Transfer: ${v.transferDate || fmtDate()}

4. Nature of Restrictions: Subject to repurchase option by ${lh.companyName} at original purchase price upon termination of service, lapsing over 48 months (12-month cliff).

5. Fair Market Value at Transfer: $${total.toFixed(2)} ($${v.pricePerShare || "0.0001"} per share)
6. Amount Paid for Property:      $${total.toFixed(2)}
7. Amount to Include in Gross Income: $0.00

Copies of this statement have been furnished to ${lh.companyName}.

Signature of Taxpayer: ___________________________   Date: ${fmtDate()}

[Mandatory Notice: Consult a US CPA/tax attorney and retain your USPS Certified Mail green receipt permanently.]`;
    },
  },
  {
    id: "cs-board-esop",
    category: "cs",
    jurisdiction: "IN",
    complianceTag: "Companies Act s.62(1)(b) · Rule 12 · SH-6",
    name: "Board Resolution — ESOP Grant (India)",
    summary: "Board (or compensation committee) grant of options under a plan the members approved by special resolution, with Rule 12 limits stated.",
    fields: [
      { key: "planName", label: "Plan name", placeholder: "ESOP 2026", defaultValue: "" },
      { key: "srDate", label: "Date of members' special resolution approving the plan", placeholder: "1 October 2026", defaultValue: "" },
      { key: "grantee", label: "Employee name", placeholder: "Rohan Kulkarni", defaultValue: "" },
      { key: "options", label: "Options granted", placeholder: "18000", defaultValue: "" },
      { key: "exercisePrice", label: "Exercise price per option (INR)", placeholder: "10", defaultValue: "" },
      { key: "vesting", label: "Vesting schedule", placeholder: "25% after 12 months, then quarterly over 36 months", defaultValue: "" },
    ],
    render: (lh, v) => `**CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF ${lh.companyName.toUpperCase()}**
CIN: ${lh.cin || "[[blank:CIN]]"} · Date: ${fmtDate()}

**Grant of employee stock options**

"RESOLVED THAT pursuant to Section 62(1)(b) of the Companies Act, 2013, Rule 12 of the Companies (Share Capital and Debentures) Rules, 2014 and the ${v.planName || "[[blank:Plan name]]"} approved by the members by special resolution on ${v.srDate || "[[blank:Special resolution date]]"}, the Board grants ${Number(v.options || 0).toLocaleString("en-IN")} options to ${v.grantee || "[[blank:Employee]]"}, each to acquire one equity share at an exercise price of ₹${v.exercisePrice || "[[blank:Exercise price]]"}, vesting ${v.vesting || "[[blank:Vesting schedule]]"}, subject to a minimum vesting period of one year from grant (Rule 12(6)(a)).

RESOLVED FURTHER THAT a grant letter be issued and the grant be entered in the Register of Employee Stock Options in Form SH-6 (Rule 12(10))."

[[sign:${lh.signatoryName}|${lh.signatoryTitle || "Director"}]]

Note: options cannot be granted to an independent director, or to a promoter or a director holding more than 10% of the equity (directly or through relatives or a body corporate), except in a DPIIT-recognised startup within 10 years of incorporation (Rule 12(1) proviso). Options are not transferable and cannot be pledged (Rule 12(8)). On exercise the perquisite is taxed as salary; eligible startups' employees may defer that tax (s.392(3), Income-tax Act 2025).`,
  },
  {
    id: "cs-board-director",
    category: "cs",
    jurisdiction: "IN",
    complianceTag: "Companies Act s.161(1), s.170 · DIR-12",
    name: "Board Resolution — Appointment of Director (DIR-12)",
    summary: "Board Resolution appointing an Additional Director with DIN, Form DIR-2 consent & ROC e-Form DIR-12 authorization.",
    fields: [
      { key: "directorName", label: "Appointee Full Name", placeholder: "Vikramaditya Rao", defaultValue: "Vikramaditya Rao" },
      { key: "din", label: "Director Identification Number (DIN)", placeholder: "09841234", defaultValue: "09841234" },
      { key: "effectiveDate", label: "Effective Date", placeholder: "01 December 2026", defaultValue: "01 December 2026" },
    ],
    render: (lh, v) => `CERTIFIED TRUE COPY OF BOARD RESOLUTION — APPOINTMENT OF ADDITIONAL DIRECTOR
${lh.companyName.toUpperCase()} · CIN: ${lh.cin || "Pending"} · Date: ${fmtDate()}

"RESOLVED THAT pursuant to Section 161(1) of the Companies Act, 2013 and the Articles of Association of the Company, ${v.directorName || "Appointee"} (DIN: ${v.din || "Pending"}), who has submitted consent in Form DIR-2 and declaration in Form DIR-8, be and is hereby appointed as Additional Director of ${lh.companyName} with effect from ${v.effectiveDate || fmtDate()}.

RESOLVED FURTHER THAT the Additional Director shall hold office up to the date of the next annual general meeting or the last date on which it should have been held, whichever is earlier, and that any Director be authorised to file e-Form DIR-12 with the Registrar of Companies within 30 days and enter the appointment in the register of directors and key managerial personnel under Section 170 read with Rule 17. The appointee shall disclose interests in Form MBP-1 at the first Board meeting attended (Section 184(1))."

For ${lh.companyName},
${lh.signatoryName || "Director"} · ${lh.signatoryTitle || "Director"}`,
  },
  {
    id: "cs-board-bank",
    category: "cs",
    jurisdiction: "BOTH",
    complianceTag: "Banking Mandate Resolution",
    name: "Board Resolution — Corporate Bank Account",
    summary: "Standard bank account opening & authorized signatory resolution accepted by HDFC/ICICI/Mercury/SVB.",
    fields: [
      { key: "bankName", label: "Bank Name & Branch", placeholder: "Bank name and branch", defaultValue: "" },
      { key: "signatory", label: "Authorized Signatory", placeholder: "Aarav Deshmukh (Director)", defaultValue: "Aarav Deshmukh (Director)" },
    ],
    render: (lh, v) => `CERTIFIED TRUE COPY OF BOARD RESOLUTION — CORPORATE BANK ACCOUNT
${lh.companyName.toUpperCase()} · ID: ${lh.cin || "Pending"} · Date: ${fmtDate()}

"RESOLVED THAT a Corporate Checking / Current Account in the name of ${lh.companyName} be opened with ${v.bankName || "the Bank"}, and that ${v.signatory || lh.signatoryName} be and is hereby authorized singly to execute account agreements, wire transfers, ACH/NEFT/UPI mandates, corporate cards, and online treasury operations on behalf of the Company."

For ${lh.companyName},
${lh.signatoryName || "Director"} · ${lh.signatoryTitle || "Director"}`,
  },
  {
    id: "cs-share-certificate",
    category: "cs",
    jurisdiction: "IN",
    complianceTag: "Companies Act s.46, s.56(4) · Form SH-1 · Stamp duty",
    name: "Share Certificate (Form SH-1)",
    summary: "SH-1 certificate with folio, class, face value and paid-up amount as fields (not fixed at ₹10), signed by two directors or a director and the CS.",
    fields: [
      { key: "holderName", label: "Registered holder", placeholder: "Aarav Deshmukh", defaultValue: "" },
      { key: "folio", label: "Folio number", placeholder: "001", defaultValue: "" },
      { key: "certNo", label: "Certificate number", placeholder: "001", defaultValue: "" },
      { key: "shareClass", label: "Class", placeholder: "Equity", defaultValue: "Equity" },
      { key: "shares", label: "Number of shares", placeholder: "50000", defaultValue: "" },
      { key: "faceValue", label: "Face value per share (₹)", placeholder: "10", defaultValue: "10" },
      { key: "paidUp", label: "Amount paid up per share (₹)", placeholder: "10", defaultValue: "10" },
      { key: "distinctive", label: "Distinctive numbers", placeholder: "000001 to 050000", defaultValue: "" },
      { key: "boardDate", label: "Board resolution date", placeholder: "29 November 2026", defaultValue: "" },
    ],
    render: (lh, v) => `**FORM NO. SH-1 · SHARE CERTIFICATE**
(Pursuant to Section 46(3) of the Companies Act, 2013 and Rule 5(2) of the Companies (Share Capital and Debentures) Rules, 2014)

${lh.companyName.toUpperCase()}
CIN: ${lh.cin || "[[blank:CIN]]"}
Registered office: ${lh.registeredAddress || "[[blank:Registered office]]"}

| Certificate No. | ${v.certNo || "[[blank:Certificate no.]]"} | Folio No. | ${v.folio || "[[blank:Folio no.]]"} |
|---|---|---|---|
| Class | ${v.shareClass || "Equity"} | Number of shares | ${Number(v.shares || 0).toLocaleString("en-IN")} |
| Face value per share | ₹${v.faceValue || "[[blank:Face value]]"} | Paid up per share | ₹${v.paidUp || "[[blank:Paid up]]"} |
| Distinctive numbers | ${v.distinctive || "[[blank:From]] to [[blank:To]]"} | Board resolution | ${v.boardDate || "[[blank:Date]]"} |

THIS IS TO CERTIFY that the person named in this certificate is the registered holder of the shares described above, subject to the Memorandum and Articles of Association of the Company.

Given under the common seal of the Company (if any) on ${fmtDate()}.

[[sign:${lh.signatoryName}|Director]]

[[sign:|Director / Company Secretary]]

Note: issue within two months of incorporation or allotment, and within one month of receiving a transfer (Section 56(4)). Two directors (or a director and the Company Secretary, where there is one) must sign (Rule 5(3)). Stamp duty on issue of shares is 0.005% of the consideration under the Indian Stamp Act, 1899 as amended in 2020, paid to your State (many States collect it through their e-stamping portal). Shares of a private company must be dematerialised before transfer or new issue once it stops being a small company (Rule 9B).`,
  },

  // ==================== LEGAL & COMMERCIAL AGREEMENTS (7 TEMPLATES: INDIA & USA) ====================
  {
    id: "legal-mutual-nda",
    category: "legal",
    jurisdiction: "BOTH",
    complianceTag: "Auto-Adapts India / Delaware Law",
    name: "Mutual Non-Disclosure Agreement (NDA)",
    summary: "Bilateral confidentiality agreement; governing law follows your company (India: courts at your registered office city; US: Delaware).",
    fields: [
      { key: "counterparty", label: "Counterparty Legal Name", placeholder: "Acme Enterprise Pvt Ltd / Corp", defaultValue: "Acme Enterprise Pvt Ltd" },
      { key: "purpose", label: "Business Purpose", placeholder: "Evaluation of enterprise AI & SaaS partnership", defaultValue: "Evaluation of enterprise AI & SaaS partnership" },
      { key: "termYears", label: "Confidentiality Term (Years)", placeholder: "3", defaultValue: "3" },
    ],
    render: (lh, v) => {
      const govLaw =
        lh.jurisdiction === "US"
          ? "Laws of the State of Delaware, United States (without regard to conflict-of-law principles); exclusive venue in Delaware / San Francisco courts."
          : `Laws of India; exclusive jurisdiction of the courts at ${seatCity(lh)}.`;
      return `MUTUAL NON-DISCLOSURE AGREEMENT (NDA)

This Mutual Non-Disclosure Agreement ("Agreement") is entered into on ${fmtDate()} between:
1. ${lh.companyName}, having its office at ${lh.registeredAddress} ("First Party"); and
2. ${v.counterparty || "Counterparty"} ("Second Party").

1. PURPOSE: The parties wish to evaluate ${v.purpose || "a commercial relationship"} and may exchange proprietary technical, source code, financial, and customer information ("Confidential Information").
2. OBLIGATIONS: Each receiving party shall protect Confidential Information using at least reasonable care, restrict access to need-to-know personnel bound by confidentiality, and not reverse-engineer or disclose it to third parties.
3. EXCLUSIONS: Excludes public domain info, independently developed material, or legally compelled disclosures with prior notice.
4. SURVIVAL: Confidentiality obligations survive for ${v.termYears || "3"} years from disclosure.
5. GOVERNING LAW: ${govLaw}

For ${lh.companyName}: ${lh.signatoryName || "Director"} (${lh.signatoryTitle || "Director"})
For ${v.counterparty || "Counterparty"}: ___________________________ (Authorized Signatory)`;
    },
  },
  {
    id: "legal-mou",
    category: "legal",
    jurisdiction: "BOTH",
    complianceTag: "Partner & Sales Commission MoU",
    name: "Commercial Partnership & Commission MoU",
    summary: "Channel sales / referral MoU with net-revenue commission terms, settlement SLA & non-exclusivity.",
    fields: [
      { key: "partner", label: "Partner Organization / Agent", placeholder: "Vikram Menon (Channel Partner)", defaultValue: "Vikram Menon (Channel Partner)" },
      { key: "scope", label: "Scope of Collaboration", placeholder: "Client introductions and enterprise distribution", defaultValue: "Client introductions and enterprise distribution" },
      { key: "commissionPct", label: "Commission / Revenue Share (%)", placeholder: "10", defaultValue: "10" },
    ],
    render: (lh, v) => `MEMORANDUM OF UNDERSTANDING (MoU) — COMMERCIAL PARTNERSHIP

Executed on ${fmtDate()} between ${lh.companyName} ("Company") and ${v.partner || "Partner"} ("Partner").

1. OBJECTIVE & SCOPE
   The parties agree to collaborate on: ${v.scope || "Strategic commercial distribution and qualified enterprise referrals"}.

2. COMMERCIALS & COMMISSION SETTLEMENT
   For every qualified client introduced by Partner that executes a paid contract with ${lh.companyName}, Partner shall earn a commission of ${v.commissionPct || "10"}% on net collected revenue (excluding applicable GST/sales tax), settled within 15 days of receipt against a valid invoice.

3. NON-EXCLUSIVITY & TERMINATION
   Valid for 12 months from execution; either party may terminate with 30 days' written notice. Commissions on already-closed deals remain payable.

4. GOVERNING LAW: ${lh.jurisdiction === "US" ? "State of Delaware, USA." : `Laws of India; courts at ${seatCity(lh)}.`}

For ${lh.companyName}: ${lh.signatoryName || "Director"}
For ${v.partner || "Partner"}: ___________________________`,
  },
  {
    id: "legal-msa-sow",
    category: "legal",
    jurisdiction: "BOTH",
    complianceTag: "B2B SaaS / Services MSA",
    name: "Master Services Agreement (MSA) & SOW",
    summary: "Enterprise B2B Master Services Agreement with payment milestones, liability cap & IP ownership.",
    fields: [
      { key: "client", label: "Client Legal Name", placeholder: "Helios Grid Systems", defaultValue: "Helios Grid Systems" },
      { key: "deliverables", label: "Statement of Work (SOW)", placeholder: "Enterprise AI platform deployment & 12-month SLA", defaultValue: "Enterprise AI platform deployment & 12-month SLA" },
      { key: "contractValue", label: "Total Contract Value", placeholder: "140000", defaultValue: "140000" },
    ],
    render: (lh, v) => `MASTER SERVICES AGREEMENT (MSA) & STATEMENT OF WORK #1

Effective Date: ${fmtDate()}
Provider: ${lh.companyName}   |   Client: ${v.client || "Client"}

1. SCOPE OF SERVICES: Provider shall deliver ${v.deliverables || "agreed software and consulting deliverables"}.
2. FEES & PAYMENT TERMS: Total contract value of ${fmtMoney(Number(v.contractValue || 0), lh.currency)}, payable Net-15 from invoice date.
3. INTELLECTUAL PROPERTY: Provider retains all pre-existing platform IP and libraries; Client receives a paid-up license to deliverables upon full payment.
4. LIMITATION OF LIABILITY: Neither party is liable for indirect or consequential damages; aggregate liability is capped at fees paid in the preceding 12 months.
5. GOVERNING LAW: ${lh.jurisdiction === "US" ? "State of Delaware, USA." : `Laws of India; courts at ${seatCity(lh)}.`}

For ${lh.companyName}: ${lh.signatoryName || "Director"}
For ${v.client || "Client"}: ___________________________`,
  },
  {
    id: "legal-consultant-ip",
    category: "legal",
    jurisdiction: "BOTH",
    complianceTag: "India s.393 TDS · Copyright Act s.18–19 · US 1099",
    name: "Consultant / Freelancer IP Assignment & PIIA",
    summary: "Independent contractor agreement with a written IP assignment that meets the Copyright Act (India) or work-for-hire (US), and the right TDS reference.",
    fields: [
      { key: "consultant", label: "Consultant Name", placeholder: "Karan Sharma", defaultValue: "Karan Sharma" },
      { key: "deliverables", label: "Deliverables / Scope", placeholder: "UI/UX design system and frontend architecture", defaultValue: "UI/UX design system and frontend architecture" },
      { key: "feeInr", label: "Consulting Fee", placeholder: "150000", defaultValue: "150000" },
    ],
    render: (lh, v) => {
      const taxNote =
        lh.jurisdiction === "US"
          ? "Consultant is an independent contractor (IRS Form W-9 / 1099-NEC) solely responsible for self-employment taxes."
          : "Payments are subject to TDS under section 393 of the Income-tax Act, 2025 (fees for professional or technical services; section 194J under the 1961 Act for payments before 1 April 2026). Consultant charges GST where registered.";
      return `INDEPENDENT CONSULTANT & IP ASSIGNMENT AGREEMENT (PIIA)

Date: ${fmtDate()}
Between ${lh.companyName} ("Company") and ${v.consultant || "Consultant"} ("Consultant").

1. SERVICES: Consultant shall deliver ${v.deliverables || "agreed deliverables"} as an independent contractor.
2. CONSIDERATION: Company shall pay ${fmtMoney(Number(v.feeInr || 0), lh.currency)} within 15 days of deliverable sign-off. ${taxNote}
3. IP ASSIGNMENT: ${lh.jurisdiction === "US" ? `All deliverables are "works made for hire" to the extent permitted by law, and Consultant irrevocably assigns to ${lh.companyName} all other rights in them.` : `Consultant assigns to ${lh.companyName}, worldwide, for the full term of copyright and for all modes of exploitation including adaptation, reproduction, commercial use and sublicensing, all rights in the deliverables, source code and designs created under this Agreement, with effect from creation (sections 18 and 19, Copyright Act, 1957), and all rights in any invention made in performing the services. Without these particulars an assignment is presumed to last only 5 years and cover only India (section 19(5) and (6)), which is why they are stated.`}
4. INDEPENDENT CONTRACTOR: Consultant is not an employee, controls how the work is done, and is responsible for their own taxes.

For ${lh.companyName}: ${lh.signatoryName || "Director"}
Consultant (${v.consultant || "Name"}): ___________________________`;
    },
  },
  {
    id: "legal-intercompany-ip",
    category: "legal",
    jurisdiction: "BOTH",
    complianceTag: "US Parent ↔ India Sub · Transfer Pricing",
    name: "Intercompany R&D & IP Assignment Agreement (US ↔ India)",
    summary: "Solves the #1 multi-entity founder risk: clean cost-plus R&D services & IP routing between US C-Corp and India Pvt Ltd.",
    fields: [
      { key: "usParent", label: "US Parent Entity", placeholder: "Vidyuth Labs, Inc.", defaultValue: "Vidyuth Labs, Inc." },
      { key: "indiaSub", label: "India R&D Subsidiary", placeholder: "ML Dynamic Solutions Private Limited", defaultValue: "ML Dynamic Solutions Private Limited" },
      { key: "markupPct", label: "Arm's-Length Cost-Plus Markup (%)", placeholder: "12", defaultValue: "12" },
    ],
    render: (lh, v) => `INTERCOMPANY R&D SERVICES & INTELLECTUAL PROPERTY AGREEMENT

Effective Date: ${fmtDate()}
Between:
1. ${v.usParent || "Vidyuth Labs, Inc."} (Delaware C-Corporation, "Parent"); and
2. ${v.indiaSub || "ML Dynamic Solutions Private Limited"} (India Private Limited, "Service Provider").

1. R&D & ENGINEERING SERVICES: Service Provider shall perform software engineering, AI research, and product support services exclusively for Parent.
2. ARM'S-LENGTH TRANSFER PRICING: Parent shall reimburse Service Provider's actual operating costs plus an arm's-length markup of ${v.markupPct || "12"}%, settled via inward foreign remittance (FIRC / FEMA compliant) within 30 days of quarterly invoice.
3. EXCLUSIVE IP OWNERSHIP: All intellectual property developed by Service Provider's personnel under this Agreement vests solely and exclusively in ${v.usParent || "Parent"} worldwide.

For ${v.usParent || "Parent"}: ___________________________
For ${v.indiaSub || "Service Provider"}: ___________________________

[Mandatory Notice: Validate arm's-length markup with cross-border CA / US tax counsel for Transfer Pricing & FEMA compliance.]`,
  },
  {
    id: "legal-founders-agreement",
    category: "legal",
    jurisdiction: "BOTH",
    complianceTag: "4-Yr Reverse Vesting · IP",
    name: "Founders' Agreement & Reverse Vesting Deed",
    summary: "Co-founder equity split, 4-year reverse vesting with 1-year cliff, IP assignment & arbitration.",
    fields: [
      { key: "founders", label: "Co-Founders & Equity Split", placeholder: "Aarav Deshmukh (60%) & Meera Rao (40%)", defaultValue: "Aarav Deshmukh (60%) & Meera Rao (40%)" },
      { key: "vesting", label: "Reverse Vesting Terms", placeholder: "48 months with 12-month cliff", defaultValue: "48 months with 12-month cliff" },
    ],
    render: (lh, v) => `FOUNDERS' AGREEMENT & EQUITY VESTING DEED
Company: ${lh.companyName} · Date: ${fmtDate()}

1. FOUNDERS & SHAREHOLDING: ${v.founders || "Co-Founders as recorded in the Cap Table"}.
2. REVERSE VESTING: All founder equity is subject to reverse vesting over ${v.vesting || "48 months with 12-month cliff"}. Unvested shares upon voluntary departure are subject to repurchase at original par/face value.
3. PRE-INCORPORATION & ONGOING IP: All code, domains, trademarks, and inventions created prior to or after incorporation belong exclusively to ${lh.companyName}.
4. DISPUTE RESOLUTION: ${lh.jurisdiction === "US" ? "Binding arbitration under JAMS rules in Delaware / San Francisco." : `Arbitration by a sole arbitrator under the Arbitration and Conciliation Act, 1996, seated at ${seatCity(lh)}.`}

[Mandatory Notice: Submit this draft to qualified corporate legal counsel before execution.]`,
  },
  {
    id: "legal-advisor-fast",
    category: "legal",
    jurisdiction: "US",
    complianceTag: "Founder Institute FAST · 2-Yr Vesting",
    name: "Startup Advisor Equity Agreement (FAST Format)",
    summary: "Standard Silicon Valley advisor equity agreement (0.25%–1.0% vesting over 24 months, 3-month cliff).",
    fields: [
      { key: "advisorName", label: "Advisor Name", placeholder: "Dr. Sarah Lin", defaultValue: "Dr. Sarah Lin" },
      { key: "equityPct", label: "Advisory Equity (%)", placeholder: "0.50", defaultValue: "0.50" },
      { key: "focus", label: "Advisory Focus", placeholder: "Enterprise GTM, fundraising introductions & architecture review", defaultValue: "Enterprise GTM, fundraising introductions & architecture review" },
    ],
    render: (lh, v) => `ADVISOR AGREEMENT (FAST STANDARD FORMAT)
Company: ${lh.companyName} · Advisor: ${v.advisorName || "Advisor"} · Date: ${fmtDate()}

1. ADVISORY SERVICES: Advisor shall provide strategic guidance on ${v.focus || "product, GTM, and fundraising"} (approx. 4 hours/month).
2. EQUITY COMPENSATION: Subject to Board approval, Company grants Advisor options/restricted stock equal to ${v.equityPct || "0.50"}% of fully diluted equity, vesting monthly over 24 months with a 3-month cliff and 100% single-trigger acceleration upon Change of Control.
3. CONFIDENTIALITY & IP: Advisor agrees to keep all Company information confidential and assigns any inventions created directly for the Company.

For ${lh.companyName}: ${lh.signatoryName || "CEO"}
Advisor (${v.advisorName || "Advisor"}): ___________________________`,
  },
];
