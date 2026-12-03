import type { CompanyJurisdiction, CompanyLetterhead, OpsDocCategory } from "./store";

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
    complianceTag: "India Shops & Est. · EPF · IP",
    name: "Employment Offer & Appointment Letter (India)",
    summary: "Complete Indian startup offer letter with CTC structure, ESOP grant, probation, notice & airtight IP clause.",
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
   • Statutory Deductions (EPF + PT + Est. TDS): ₹${pay.totalDeductions.toLocaleString("en-IN")} / month
   • Estimated Net Take-Home: ₹${pay.netPay.toLocaleString("en-IN")} / month

2. EMPLOYEE STOCK OPTIONS (ESOP)
   Subject to Board approval under the Company's ESOP Plan, you will be granted ${Number(v.esopOptions || 0).toLocaleString("en-IN")} stock options vesting over 4 years with a 1-year cliff (25% at month 12, monthly thereafter).

3. PROBATION, CONFIDENTIALITY & INTELLECTUAL PROPERTY ASSIGNMENT
   Your initial probation period is 3 months. All software, source code, models, designs, and inventions conceived during employment are irrevocably assigned worldwide to ${lh.companyName} under the Copyright Act, 1957 and Patents Act, 1970.

4. NOTICE PERIOD & GOVERNING LAW
   Post confirmation, either party may terminate employment with 30 days' written notice or basic salary in lieu thereof. Governed by the laws of India.

For ${lh.companyName},
${lh.signatoryName || "Authorized Signatory"} · ${lh.signatoryTitle || "Director"}`;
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
    complianceTag: "India EPF · PT · TDS",
    name: "Monthly Salary Slip / Payroll Statement (India)",
    summary: "Statutory India payslip with Basic, HRA, EPF (₹1,800 cap), Karnataka PT, Est. TDS & Net Payable.",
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

This is a system-generated statutory payroll statement issued by ${lh.companyName}.`;
    },
  },
  {
    id: "hr-us-paystub",
    category: "hr",
    jurisdiction: "US",
    complianceTag: "US W-2 · FICA · 401(k)",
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

NET DIRECT DEPOSIT (ACH): $${pay.netPay.toLocaleString("en-US")}`;
    },
  },
  {
    id: "hr-relieving-experience",
    category: "hr",
    jurisdiction: "IN",
    complianceTag: "Full & Final · BGV Ready",
    name: "Relieving & Experience Certificate",
    summary: "Formal full-and-final relieving letter and tenure verification certificate for background checks.",
    fields: [
      { key: "employeeName", label: "Employee Name", placeholder: "Siddharth Rao", defaultValue: "Siddharth Rao" },
      { key: "designation", label: "Last Held Designation", placeholder: "Product Designer", defaultValue: "Product Designer" },
      { key: "startDate", label: "Joining Date", placeholder: "10 Jan 2025", defaultValue: "10 Jan 2025" },
      { key: "lastDay", label: "Last Working Day", placeholder: "28 Nov 2026", defaultValue: "28 Nov 2026" },
    ],
    render: (lh, v) => `Date: ${fmtDate()}

TO WHOMSOEVER IT MAY CONCERN
RELIEVING & EXPERIENCE CERTIFICATE

This is to certify that ${v.employeeName || "Employee"} was employed full-time with ${lh.companyName} from ${v.startDate || "Start Date"} to ${v.lastDay || "End Date"} in the capacity of ${v.designation || "Role"}.

We confirm that ${v.employeeName || "the employee"} has been formally relieved from all duties and responsibilities effective close of business on ${v.lastDay || "End Date"}, all company assets have been returned, and Full & Final (F&F) settlement formalities have been duly completed.

During their tenure, they demonstrated strong ownership, integrity, and professionalism. We wish them continued success.

For ${lh.companyName},
${lh.signatoryName || "Authorized Signatory"} · ${lh.signatoryTitle || "Director"}`,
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

All other terms and conditions of your employment agreement remain unchanged. Thank you for helping build ${lh.companyName}.

For ${lh.companyName},
${lh.signatoryName || "Authorized Signatory"} · ${lh.signatoryTitle || "Director"}`,
  },
  {
    id: "hr-posh-policy",
    category: "hr",
    jurisdiction: "IN",
    complianceTag: "POSH Act, 2013 (Mandatory 10+)",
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
   Complaints must be submitted in writing within 3 months of the incident. The ICC shall complete its inquiry within 90 days in strict confidentiality and submit its annual report to the District Officer as required under Section 21 of the POSH Act.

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

1. STIPEND: You will receive a monthly stipend of ${fmtMoney(Number(v.stipend || 0), lh.currency)}, disbursed at the end of each calendar month.
2. CONFIDENTIALITY & IP: All code, research, datasets, and work product developed during your internship remain the exclusive intellectual property of ${lh.companyName}.
3. COMPLETION CERTIFICATE: Upon successful completion, you will receive an official Internship Completion Certificate and consideration for a Pre-Placement Offer (PPO).

For ${lh.companyName},
${lh.signatoryName || "Authorized Signatory"} · ${lh.signatoryTitle || "Director"}`,
  },

  // ==================== COMPANY SECRETARY / CORPSEC (7 TEMPLATES: INDIA & USA) ====================
  {
    id: "cs-board-allotment",
    category: "cs",
    jurisdiction: "IN",
    complianceTag: "Companies Act Sec 42 & 62 · PAS-3",
    name: "Board Resolution — Share Allotment (PAS-3)",
    summary: "Companies Act, 2013 Section 42/62 Board Resolution for equity/CCPS allotment & Form PAS-3 filing.",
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

"RESOLVED THAT pursuant to Sections 42 and 62(1)(c) of the Companies Act, 2013 and the rules made thereunder, the Board of Directors hereby approves the allotment of ${Number(v.shareCount || 10000).toLocaleString("en-IN")} shares at an issue price of ₹${Number(v.issuePrice || 1250).toLocaleString("en-IN")} per share (aggregating to ₹${total.toLocaleString("en-IN")}) to ${v.allottee || "Investor"}.

RESOLVED FURTHER THAT any Director of the Company be authorized to file e-Form PAS-3 with the Registrar of Companies within 15 days of allotment as required by Section 42(8), issue share certificates in Form SH-1, and update the Register of Members in Form MGT-1."

CERTIFIED TRUE COPY · For ${lh.companyName} (CIN: ${lh.cin || "Pending"})
${lh.signatoryName || "Director"} · ${lh.signatoryTitle || "Director"}

[Mandatory Notice: Draft requires qualified Company Secretary / CA verification prior to MCA filing.]`;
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
    complianceTag: "Companies Act · Form SH-6",
    name: "Board Resolution — ESOP Option Grant (India)",
    summary: "Formal Board approval granting ESOP options from the approved pool & updating Form SH-6.",
    fields: [
      { key: "grantee", label: "Employee Name", placeholder: "Rohan Kulkarni", defaultValue: "Rohan Kulkarni" },
      { key: "options", label: "Options Granted", placeholder: "18000", defaultValue: "18000" },
      { key: "exercisePrice", label: "Exercise Price (INR)", placeholder: "10", defaultValue: "10" },
      { key: "vesting", label: "Vesting Schedule", placeholder: "4 years with 1-year cliff", defaultValue: "4 years with 1-year cliff" },
    ],
    render: (lh, v) => `CERTIFIED TRUE COPY OF BOARD RESOLUTION — ESOP GRANT
${lh.companyName.toUpperCase()} · CIN: ${lh.cin || "Pending"} · Date: ${fmtDate()}

"RESOLVED THAT pursuant to the approved Employee Stock Option Plan of ${lh.companyName}, the Board hereby approves the grant of ${Number(v.options || 18000).toLocaleString("en-IN")} Employee Stock Options to ${v.grantee || "Employee"} at an exercise price of ₹${v.exercisePrice || "10"} per option, vesting over ${v.vesting || "4 years with 1-year cliff"}.

RESOLVED FURTHER THAT the Company Secretary / HR Head be authorized to issue the formal ESOP Grant Letter and record this grant in Form SH-6 (Register of Employee Stock Options)."

For ${lh.companyName},
${lh.signatoryName || "Director"} · ${lh.signatoryTitle || "Director"}`,
  },
  {
    id: "cs-board-director",
    category: "cs",
    jurisdiction: "IN",
    complianceTag: "Companies Act Sec 161 · DIR-12",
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

RESOLVED FURTHER THAT any Director be authorized to file e-Form DIR-12 with the Registrar of Companies within 30 days and update the Register of Directors (MBP-1 / Sec 170)."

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
      { key: "bankName", label: "Bank Name & Branch", placeholder: "HDFC Bank, HSR Layout Bengaluru / Mercury", defaultValue: "HDFC Bank, HSR Layout Bengaluru" },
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
    complianceTag: "Companies Act · Form SH-1",
    name: "Equity Share Certificate Draft (Form SH-1)",
    summary: "Formal Indian Equity Share Certificate layout with folio number, distinctive numbers & face value.",
    fields: [
      { key: "holderName", label: "Registered Shareholder Name", placeholder: "Aarav Deshmukh", defaultValue: "Aarav Deshmukh" },
      { key: "certNo", label: "Certificate No.", placeholder: "SH-001", defaultValue: "SH-001" },
      { key: "shares", label: "Number of Equity Shares", placeholder: "50000", defaultValue: "50000" },
      { key: "distinctive", label: "Distinctive Numbers", placeholder: "000001 to 050000", defaultValue: "000001 to 050000" },
    ],
    render: (lh, v) => `FORM NO. SH-1 · EQUITY SHARE CERTIFICATE
(Pursuant to Section 46(3) of the Companies Act, 2013 and Rule 5(2) of Companies (Share Capital and Debentures) Rules, 2014)

Company: ${lh.companyName.toUpperCase()} · CIN: ${lh.cin || "Pending"}
Certificate No.: ${v.certNo || "SH-001"}   |   Issue Date: ${fmtDate()}

THIS IS TO CERTIFY that ${v.holderName || "Shareholder"} is the Registered Holder of ${Number(v.shares || 50000).toLocaleString("en-IN")} Equity Shares of Face Value ₹10/- each, fully paid-up, bearing Distinctive Numbers ${v.distinctive || "000001 to 050000"}, subject to the Memorandum and Articles of Association of the Company.

Given under the authority of the Board of Directors of ${lh.companyName}:
Director 1: ${lh.signatoryName || "Director"}        Director 2 / CS: ___________________________`,
  },

  // ==================== LEGAL & COMMERCIAL AGREEMENTS (7 TEMPLATES: INDIA & USA) ====================
  {
    id: "legal-mutual-nda",
    category: "legal",
    jurisdiction: "BOTH",
    complianceTag: "Auto-Adapts India / Delaware Law",
    name: "Mutual Non-Disclosure Agreement (NDA)",
    summary: "Bilateral confidentiality agreement automatically adapting governing law to India (Bengaluru) or Delaware (USA).",
    fields: [
      { key: "counterparty", label: "Counterparty Legal Name", placeholder: "Acme Enterprise Pvt Ltd / Corp", defaultValue: "Acme Enterprise Pvt Ltd" },
      { key: "purpose", label: "Business Purpose", placeholder: "Evaluation of enterprise AI & SaaS partnership", defaultValue: "Evaluation of enterprise AI & SaaS partnership" },
      { key: "termYears", label: "Confidentiality Term (Years)", placeholder: "3", defaultValue: "3" },
    ],
    render: (lh, v) => {
      const govLaw =
        lh.jurisdiction === "US"
          ? "Laws of the State of Delaware, United States (without regard to conflict-of-law principles); exclusive venue in Delaware / San Francisco courts."
          : "Laws of India; exclusive jurisdiction of the courts at Bengaluru, Karnataka.";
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

4. GOVERNING LAW: ${lh.jurisdiction === "US" ? "State of Delaware, USA." : "Laws of India; courts at Bengaluru, Karnataka."}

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
5. GOVERNING LAW: ${lh.jurisdiction === "US" ? "State of Delaware, USA." : "Laws of India; Bengaluru jurisdiction."}

For ${lh.companyName}: ${lh.signatoryName || "Director"}
For ${v.client || "Client"}: ___________________________`,
  },
  {
    id: "legal-consultant-ip",
    category: "legal",
    jurisdiction: "BOTH",
    complianceTag: "India 194J / US 1099 · PIIA",
    name: "Consultant / Freelancer IP Assignment & PIIA",
    summary: "Independent contractor services agreement with work-for-hire IP ownership (auto-adapts 194J TDS vs. US 1099).",
    fields: [
      { key: "consultant", label: "Consultant Name", placeholder: "Karan Sharma", defaultValue: "Karan Sharma" },
      { key: "deliverables", label: "Deliverables / Scope", placeholder: "UI/UX design system and frontend architecture", defaultValue: "UI/UX design system and frontend architecture" },
      { key: "feeInr", label: "Consulting Fee", placeholder: "150000", defaultValue: "150000" },
    ],
    render: (lh, v) => {
      const taxNote =
        lh.jurisdiction === "US"
          ? "Consultant is an independent contractor (IRS Form W-9 / 1099-NEC) solely responsible for self-employment taxes."
          : "Subject to applicable TDS under Section 194J of the Income Tax Act, 1961.";
      return `INDEPENDENT CONSULTANT & IP ASSIGNMENT AGREEMENT (PIIA)

Date: ${fmtDate()}
Between ${lh.companyName} ("Company") and ${v.consultant || "Consultant"} ("Consultant").

1. SERVICES: Consultant shall deliver ${v.deliverables || "agreed deliverables"} as an independent contractor.
2. CONSIDERATION: Company shall pay ${fmtMoney(Number(v.feeInr || 0), lh.currency)} within 15 days of deliverable sign-off. ${taxNote}
3. COMPLETE IP ASSIGNMENT: All copyrights, source code, designs, inventions, and deliverables created under this Agreement are "works made for hire" and are hereby irrevocably assigned worldwide and in perpetuity to ${lh.companyName}.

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
4. DISPUTE RESOLUTION: ${lh.jurisdiction === "US" ? "Binding arbitration under JAMS rules in Delaware / San Francisco." : "Arbitration under the Arbitration and Conciliation Act, 1996 seated in Bengaluru."}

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
