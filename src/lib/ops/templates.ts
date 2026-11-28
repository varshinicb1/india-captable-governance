import type { CompanyLetterhead, OpsDocCategory } from "./store";

export interface DocTemplateDef {
  id: string;
  category: OpsDocCategory;
  name: string;
  summary: string;
  fields: Array<{ key: string; label: string; placeholder: string; defaultValue?: string }>;
  render: (lh: CompanyLetterhead, values: Record<string, string>) => string;
}

function fmtDate(d?: string): string {
  if (d?.trim()) return d.trim();
  return new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });
}

export function computeIndianMonthlyPayroll(annualCtcInr: number) {
  const monthlyGross = Math.round(annualCtcInr / 12);
  const basic = Math.round(monthlyGross * 0.45);
  const hra = Math.round(basic * 0.4);
  const specialAllowance = Math.max(0, monthlyGross - basic - hra);
  const employeePf = Math.min(1800, Math.round(basic * 0.12));
  const profTax = monthlyGross >= 25000 ? 200 : 0;
  const estTds = annualCtcInr > 1200000 ? Math.round(((annualCtcInr - 1200000) * 0.15) / 12) : 0;
  const totalDeductions = employeePf + profTax + estTds;
  const netPay = Math.max(0, monthlyGross - totalDeductions);
  return { monthlyGross, basic, hra, specialAllowance, employeePf, profTax, estTds, totalDeductions, netPay };
}

export const DOC_TEMPLATES: DocTemplateDef[] = [
  // ==================== HR AGENT ====================
  {
    id: "hr-offer-letter",
    category: "hr",
    name: "Employment Offer & Appointment Letter",
    summary: "Complete Indian startup offer letter with CTC structure, ESOP grant, probation & IP clause.",
    fields: [
      { key: "employeeName", label: "Candidate Full Name", placeholder: "Rohan Kulkarni", defaultValue: "Rohan Kulkarni" },
      { key: "designation", label: "Designation", placeholder: "Senior Full-Stack Engineer", defaultValue: "Senior Full-Stack Engineer" },
      { key: "department", label: "Department", placeholder: "Engineering", defaultValue: "Engineering" },
      { key: "annualCtc", label: "Annual CTC (INR)", placeholder: "2200000", defaultValue: "2200000" },
      { key: "esopOptions", label: "ESOP Options", placeholder: "18000", defaultValue: "18000" },
      { key: "joiningDate", label: "Joining Date", placeholder: "01 December 2026", defaultValue: "01 December 2026" },
    ],
    render: (lh, v) => {
      const ctc = Number(v.annualCtc || 1800000);
      const pay = computeIndianMonthlyPayroll(ctc);
      return `Date: ${fmtDate()}
To,
${v.employeeName || "Candidate Name"}

SUBJECT: OFFER OF EMPLOYMENT & APPOINTMENT — ${(v.designation || "Role").toUpperCase()}

Dear ${v.employeeName || "Candidate"},

We are pleased to offer you full-time employment with ${lh.companyName} ("the Company") as ${v.designation || "Team Member"} in the ${v.department || "Core"} department, effective ${v.joiningDate || fmtDate()}.

1. COMPENSATION & MONTHLY BREAKDOWN (ANNUAL CTC: ₹${ctc.toLocaleString("en-IN")})
   • Basic Salary: ₹${pay.basic.toLocaleString("en-IN")} / month
   • House Rent Allowance (HRA): ₹${pay.hra.toLocaleString("en-IN")} / month
   • Special Allowance: ₹${pay.specialAllowance.toLocaleString("en-IN")} / month
   • Monthly Gross: ₹${pay.monthlyGross.toLocaleString("en-IN")} / month
   • Statutory Deductions (PF + PT + Est. TDS): ₹${pay.totalDeductions.toLocaleString("en-IN")} / month
   • Estimated Net Take-Home: ₹${pay.netPay.toLocaleString("en-IN")} / month

2. EMPLOYEE STOCK OPTIONS (ESOP)
   Subject to Board approval under the Company's ESOP Plan, you will be granted ${Number(v.esopOptions || 0).toLocaleString("en-IN")} stock options vesting over 4 years with a 1-year cliff (25% at month 12, monthly thereafter).

3. PROBATION, CONFIDENTIALITY & INTELLECTUAL PROPERTY
   Your initial probation period is 3 months. All work product, code, designs, and inventions created during employment vest exclusively with ${lh.companyName}.

4. NOTICE PERIOD
   Post confirmation, either party may terminate employment with 30 days' written notice or salary in lieu thereof.

Please sign and return a copy of this letter to confirm acceptance.

For ${lh.companyName},

${lh.signatoryName || "Authorized Signatory"}
${lh.signatoryTitle || "Director"}`;
    },
  },
  {
    id: "hr-payslip",
    category: "hr",
    name: "Monthly Salary Slip / Payroll Statement",
    summary: "Statutory India payslip with Basic, HRA, PF, Professional Tax, TDS & Net Payable.",
    fields: [
      { key: "employeeName", label: "Employee Name", placeholder: "Priya Nair", defaultValue: "Priya Nair" },
      { key: "empCode", label: "Employee Code", placeholder: "MLDS-002", defaultValue: "MLDS-002" },
      { key: "designation", label: "Designation", placeholder: "Head of People Operations", defaultValue: "Head of People Operations" },
      { key: "payMonth", label: "Pay Period", placeholder: "November 2026", defaultValue: "November 2026" },
      { key: "annualCtc", label: "Annual CTC (INR)", placeholder: "1800000", defaultValue: "1800000" },
    ],
    render: (lh, v) => {
      const pay = computeIndianMonthlyPayroll(Number(v.annualCtc || 1800000));
      return `SALARY SLIP FOR THE MONTH OF ${(v.payMonth || "NOVEMBER 2026").toUpperCase()}

Employee Name: ${v.employeeName || "Employee"}        Employee ID: ${v.empCode || "MLDS-001"}
Designation:   ${v.designation || "Role"}             Company:     ${lh.companyName}
Issue Date:    ${fmtDate()}

EARNINGS (INR)                                  DEDUCTIONS (INR)
----------------------------------------------  ----------------------------------------------
Basic Salary              ₹${pay.basic.toLocaleString("en-IN").padStart(12)}    Provident Fund (EPF)      ₹${pay.employeePf.toLocaleString("en-IN").padStart(10)}
House Rent Allowance      ₹${pay.hra.toLocaleString("en-IN").padStart(12)}    Professional Tax (PT)     ₹${pay.profTax.toLocaleString("en-IN").padStart(10)}
Special Allowance         ₹${pay.specialAllowance.toLocaleString("en-IN").padStart(12)}    Income Tax (Est. TDS)     ₹${pay.estTds.toLocaleString("en-IN").padStart(10)}
----------------------------------------------  ----------------------------------------------
GROSS EARNINGS            ₹${pay.monthlyGross.toLocaleString("en-IN").padStart(12)}    TOTAL DEDUCTIONS          ₹${pay.totalDeductions.toLocaleString("en-IN").padStart(10)}

NET SALARY PAYABLE: ₹${pay.netPay.toLocaleString("en-IN")} (Credited via NEFT / IMPS)

This is a system-generated payroll statement issued by ${lh.companyName}.`;
    },
  },
  {
    id: "hr-relieving-experience",
    category: "hr",
    name: "Relieving & Experience Certificate",
    summary: "Formal full-and-final relieving letter and tenure verification certificate.",
    fields: [
      { key: "employeeName", label: "Employee Name", placeholder: "Siddharth Rao", defaultValue: "Siddharth Rao" },
      { key: "designation", label: "Last Held Designation", placeholder: "Product Designer", defaultValue: "Product Designer" },
      { key: "startDate", label: "Joining Date", placeholder: "10 Jan 2025", defaultValue: "10 Jan 2025" },
      { key: "lastDay", label: "Last Working Day", placeholder: "28 Nov 2026", defaultValue: "28 Nov 2026" },
    ],
    render: (lh, v) => `Date: ${fmtDate()}

TO WHOMSOEVER IT MAY CONCERN
RELIEVING & EXPERIENCE CERTIFICATE

This is to certify that ${v.employeeName || "Employee"} was employed with ${lh.companyName} from ${v.startDate || "Start Date"} to ${v.lastDay || "End Date"} in the capacity of ${v.designation || "Role"}.

We confirm that ${v.employeeName || "the employee"} has been formally relieved from all duties and responsibilities effective close of business on ${v.lastDay || "End Date"}, and all full-and-final settlement formalities have been duly completed.

During their tenure, they demonstrated strong professionalism, ownership, and integrity. We wish them continued success in all future endeavors.

For ${lh.companyName},

${lh.signatoryName || "Authorized Signatory"}
${lh.signatoryTitle || "Director"}`,
  },

  // ==================== COMPANY SECRETARY (CS) AGENT ====================
  {
    id: "cs-board-allotment",
    category: "cs",
    name: "Board Resolution — Share Allotment (PAS-3)",
    summary: "Companies Act, 2013 Section 42/62 Board Resolution for equity/CCPS allotment.",
    fields: [
      { key: "meetingDate", label: "Board Meeting Date", placeholder: "29 November 2026", defaultValue: "29 November 2026" },
      { key: "allottee", label: "Allottee / Investor Name", placeholder: "Peak India Seed Fund I", defaultValue: "Peak India Seed Fund I" },
      { key: "shareCount", label: "Number of Shares", placeholder: "10000", defaultValue: "10000" },
      { key: "issuePrice", label: "Issue Price per Share (INR)", placeholder: "1250", defaultValue: "1250" },
    ],
    render: (lh, v) => {
      const total = Number(v.shareCount || 10000) * Number(v.issuePrice || 1250);
      return `CERTIFIED TRUE COPY OF THE RESOLUTION PASSED AT THE MEETING OF THE BOARD OF DIRECTORS OF ${lh.companyName.toUpperCase()} HELD ON ${(v.meetingDate || fmtDate()).toUpperCase()} AT THE REGISTERED OFFICE OF THE COMPANY

ITEM: ALLOTMENT OF EQUITY / COMPULSORILY CONVERTIBLE PREFERENCE SHARES

"RESOLVED THAT pursuant to the provisions of Sections 42 and 62(1)(c) of the Companies Act, 2013 and the rules made thereunder, the approval of the Board of Directors be and is hereby accorded for the allotment of ${Number(v.shareCount || 10000).toLocaleString("en-IN")} shares at an issue price of ₹${Number(v.issuePrice || 1250).toLocaleString("en-IN")} per share (aggregating to ₹${total.toLocaleString("en-IN")}) to ${v.allottee || "Investor"}.

RESOLVED FURTHER THAT any Director of the Company be and is hereby authorized to file Return of Allotment in e-Form PAS-3 with the Registrar of Companies, issue share certificates in Form SH-1, and update the Register of Members in Form MGT-1."

CERTIFIED TRUE COPY
For ${lh.companyName} (CIN: ${lh.cin || "Pending"})

${lh.signatoryName || "Director"}
${lh.signatoryTitle || "Director"}

[Mandatory Notice: Draft generated for qualified Company Secretary / CA review prior to MCA filing.]`;
    },
  },
  {
    id: "cs-board-esop",
    category: "cs",
    name: "Board Resolution — ESOP Option Grant",
    summary: "Formal Board approval granting ESOP options from the approved pool.",
    fields: [
      { key: "grantee", label: "Employee Name", placeholder: "Rohan Kulkarni", defaultValue: "Rohan Kulkarni" },
      { key: "options", label: "Options Granted", placeholder: "18000", defaultValue: "18000" },
      { key: "exercisePrice", label: "Exercise Price (INR)", placeholder: "10", defaultValue: "10" },
      { key: "vesting", label: "Vesting Schedule", placeholder: "4 years with 1-year cliff", defaultValue: "4 years with 1-year cliff" },
    ],
    render: (lh, v) => `CERTIFIED TRUE COPY OF BOARD RESOLUTION — ESOP GRANT
${lh.companyName.toUpperCase()} · Date: ${fmtDate()}

"RESOLVED THAT pursuant to the approved Employee Stock Option Plan of ${lh.companyName}, the Board hereby approves the grant of ${Number(v.options || 18000).toLocaleString("en-IN")} Employee Stock Options to ${v.grantee || "Employee"} at an exercise price of ₹${v.exercisePrice || "10"} per option, vesting over ${v.vesting || "4 years with 1-year cliff"}.

RESOLVED FURTHER THAT the Company Secretary / HR Head be authorized to issue the formal ESOP Grant Letter and record this grant in Form SH-6 (Register of Employee Stock Options)."

For ${lh.companyName},
${lh.signatoryName || "Director"} · ${lh.signatoryTitle || "Director"}`,
  },
  {
    id: "cs-board-bank",
    category: "cs",
    name: "Board Resolution — Corporate Bank Account",
    summary: "Standard bank account opening & authorized signatory resolution for Indian banks.",
    fields: [
      { key: "bankName", label: "Bank Name & Branch", placeholder: "HDFC Bank, HSR Layout Bengaluru", defaultValue: "HDFC Bank, HSR Layout Bengaluru" },
      { key: "signatory", label: "Authorized Signatory", placeholder: "Aarav Deshmukh (Director)", defaultValue: "Aarav Deshmukh (Director)" },
    ],
    render: (lh, v) => `CERTIFIED TRUE COPY OF BOARD RESOLUTION — OPENING OF CURRENT ACCOUNT
${lh.companyName.toUpperCase()} · CIN: ${lh.cin || "Pending"} · Date: ${fmtDate()}

"RESOLVED THAT a Corporate Current Account in the name of ${lh.companyName} be opened with ${v.bankName || "the Bank"}, and that ${v.signatory || lh.signatoryName} be and is hereby authorized singly to sign cheques, execute net-banking/UPI mandates, and operate the said account on behalf of the Company."

For ${lh.companyName},
${lh.signatoryName || "Director"} · ${lh.signatoryTitle || "Director"}`,
  },

  // ==================== LEGAL AGREEMENTS AGENT ====================
  {
    id: "legal-mutual-nda",
    category: "legal",
    name: "Mutual Non-Disclosure Agreement (NDA)",
    summary: "Bilateral confidentiality agreement protecting source code, financials & client lists.",
    fields: [
      { key: "counterparty", label: "Counterparty Legal Name", placeholder: "Acme Enterprise Pvt Ltd", defaultValue: "Acme Enterprise Pvt Ltd" },
      { key: "purpose", label: "Business Purpose", placeholder: "Evaluation of SaaS enterprise licensing partnership", defaultValue: "Evaluation of SaaS enterprise licensing partnership" },
      { key: "termYears", label: "Confidentiality Term (Years)", placeholder: "3", defaultValue: "3" },
    ],
    render: (lh, v) => `MUTUAL NON-DISCLOSURE AGREEMENT

This Mutual Non-Disclosure Agreement ("Agreement") is entered into on ${fmtDate()} between:
1. ${lh.companyName}, having its registered office at ${lh.registeredAddress} ("First Party"); and
2. ${v.counterparty || "Counterparty"}, ("Second Party").

1. PURPOSE: The parties wish to explore ${v.purpose || "a commercial relationship"} and may exchange proprietary technical, financial, and business information ("Confidential Information").
2. OBLIGATIONS: Each receiving party shall protect Confidential Information with at least the same degree of care used for its own confidential assets, use it solely for the Purpose, and restrict disclosure to need-to-know personnel bound by confidentiality.
3. TERM: Confidentiality obligations shall survive for ${v.termYears || "3"} years from the date of disclosure.
4. GOVERNING LAW: Laws of India; exclusive jurisdiction of courts in Bengaluru, Karnataka.

IN WITNESS WHEREOF, the parties execute this Agreement:

For ${lh.companyName}: ${lh.signatoryName || "Director"} (${lh.signatoryTitle || "Director"})
For ${v.counterparty || "Counterparty"}: ___________________________ (Authorized Signatory)`,
  },
  {
    id: "legal-mou",
    category: "legal",
    name: "Memorandum of Understanding (MoU)",
    summary: "Commercial partnership, channel sales, or strategic alliance MoU with commission terms.",
    fields: [
      { key: "partner", label: "Partner Organization", placeholder: "Apex Advisory Partners LLP", defaultValue: "Apex Advisory Partners LLP" },
      { key: "scope", label: "Scope of Collaboration", placeholder: "Co-marketing and referral of Indian startup governance clients", defaultValue: "Co-marketing and referral of Indian startup governance clients" },
      { key: "commissionPct", label: "Referral / Revenue Share (%)", placeholder: "10", defaultValue: "10" },
    ],
    render: (lh, v) => `MEMORANDUM OF UNDERSTANDING (MoU)

Executed on ${fmtDate()} between ${lh.companyName} ("Company") and ${v.partner || "Partner"} ("Partner").

1. OBJECTIVE & SCOPE
   The parties agree to collaborate on: ${v.scope || "Strategic commercial distribution and client referrals"}.

2. COMMERCIALS & COMMISSION
   For every qualified client introduced by Partner that executes a paid annual subscription with ${lh.companyName}, Partner shall earn a commission of ${v.commissionPct || "10"}% on net collected revenue (excluding GST), settled within 15 days of receipt against a valid tax invoice.

3. NON-EXCLUSIVITY & TERM
   This MoU is valid for 12 months from execution and may be terminated by either party with 30 days' written notice.

4. GOVERNING LAW: Laws of India; jurisdiction at Bengaluru, Karnataka.

For ${lh.companyName}: ${lh.signatoryName || "Director"}
For ${v.partner || "Partner"}: ___________________________`,
  },
  {
    id: "legal-consultant-ip",
    category: "legal",
    name: "Consultant / Freelancer IP Assignment Agreement",
    summary: "Independent contractor services agreement with airtight work-for-hire IP ownership.",
    fields: [
      { key: "consultant", label: "Consultant Name", placeholder: "Karan Sharma", defaultValue: "Karan Sharma" },
      { key: "deliverables", label: "Deliverables / Scope", placeholder: "UI/UX design system and frontend components", defaultValue: "UI/UX design system and frontend components" },
      { key: "feeInr", label: "Consulting Fee (INR)", placeholder: "150000", defaultValue: "150000" },
    ],
    render: (lh, v) => `INDEPENDENT CONSULTANT & IP ASSIGNMENT AGREEMENT

Date: ${fmtDate()}
Between ${lh.companyName} ("Company") and ${v.consultant || "Consultant"} ("Consultant").

1. SERVICES: Consultant shall deliver ${v.deliverables || "agreed consulting deliverables"} as an independent contractor.
2. CONSIDERATION: Company shall pay ₹${Number(v.feeInr || 150000).toLocaleString("en-IN")} (subject to applicable TDS under Section 194J of the Income Tax Act, 1961) within 15 days of deliverable sign-off.
3. COMPLETE IP ASSIGNMENT: All copyrights, code, designs, inventions, and deliverables created under this Agreement are hereby irrevocably assigned worldwide and in perpetuity to ${lh.companyName}.

For ${lh.companyName}: ${lh.signatoryName || "Director"}
Consultant (${v.consultant || "Name"}): ___________________________`,
  },
  {
    id: "legal-founders-agreement",
    category: "legal",
    name: "Founders' Agreement & Vesting Deed",
    summary: "Co-founder equity split, 4-year reverse vesting, IP assignment, and non-compete.",
    fields: [
      { key: "founders", label: "Co-Founders & Equity Split", placeholder: "Aarav Deshmukh (60%) & Meera Rao (40%)", defaultValue: "Aarav Deshmukh (60%) & Meera Rao (40%)" },
      { key: "vesting", label: "Reverse Vesting Terms", placeholder: "48 months with 12-month cliff", defaultValue: "48 months with 12-month cliff" },
    ],
    render: (lh, v) => `FOUNDERS' AGREEMENT & EQUITY VESTING DEED
Company: ${lh.companyName} · Date: ${fmtDate()}

1. FOUNDERS & SHAREHOLDING: ${v.founders || "Co-Founders as recorded in the Cap Table"}.
2. REVERSE VESTING: All founder equity shall be subject to reverse vesting over ${v.vesting || "48 months with 12-month cliff"}. Unvested shares upon voluntary resignation shall be bought back at face value in accordance with the Companies Act, 2013.
3. IP & DEDICATION: All pre-incorporation and ongoing IP belongs exclusively to ${lh.companyName}.
4. DISPUTE RESOLUTION: Arbitration under the Arbitration and Conciliation Act, 1996 seated in Bengaluru.

[Mandatory Notice: Submit this draft to qualified corporate legal counsel before execution.]`,
  },
];
