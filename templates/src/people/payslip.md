---json
{
  "title": "Wage slip (monthly payslip)",
  "summary": "A monthly payslip from the salary structure: paid days, loss of pay, earnings, PF, ESI, profession tax, TDS and net pay in words, with employer contributions shown separately.",
  "docCategory": "hr",
  "law": "Code on Wages 2019 s.17, s.18 · Central Wages Rules 2026 · EPF & ESI · Income-tax Act 2025 s.392",
  "tags": ["payslip", "salary slip", "wage slip", "pay slip", "payroll", "salary"],
  "popular": true,
  "signing": "company",
  "calc": "payslip",
  "isNot": "Not a payroll run or a tax computation. TDS shown is an estimate unless you enter the actual figure from your payroll or CA. It does not file PF (ECR), ESI or TDS returns.",
  "review": "Use the TDS figure your payroll provider or CA computed from the employee's declarations (Form 124). In Tamil Nadu and Kerala enter profession tax yourself (local body rates, half-yearly). Add Labour Welfare Fund in the months your State collects it.",
  "unsettled": "The Central Wages Rules (8 May 2026) prescribe the wage slip; several States have not yet notified their own format, so the State form may differ.",
  "sources": ["Code on Wages 2019 s.17 (time of payment), s.18 (deductions)", "EPF Scheme para 26A, 29; PIB 2314111", "ESI S.O. 6339(E)", "State profession tax Acts", "Income-tax Act 2025 s.392"],
  "fieldSets": ["employee", "salary"],
  "fields": [
    { "key": "payPeriod", "label": "Pay month (any date in it)", "type": "date", "required": true, "default": "today" },
    { "key": "employeeCode", "label": "Employee code" },
    { "key": "joiningDate", "label": "Date of joining", "type": "date", "advanced": true },
    { "key": "pan", "label": "Employee PAN" },
    { "key": "uan", "label": "UAN (provident fund)" },
    { "key": "esiNo", "label": "ESI insurance number", "advanced": true },
    { "key": "bankAccount", "label": "Bank account (last 4 digits)", "placeholder": "XXXX 4821", "advanced": true },
    { "key": "gender", "label": "Gender", "type": "select", "options": ["Not stated", "Female", "Male", "Other"], "advanced": true, "help": "Maharashtra exempts women earning up to ₹25,000 from profession tax." },
    { "key": "lopDays", "label": "Loss-of-pay days", "type": "number", "default": "0" },
    { "key": "tds", "label": "Actual TDS this month (leave blank to estimate)", "type": "money" },
    { "key": "ptOverride", "label": "Profession tax this month (if your State is not listed)", "type": "money", "advanced": true },
    { "key": "arrears", "label": "Arrears", "type": "money", "advanced": true },
    { "key": "otherEarnings", "label": "Other earnings (reimbursement, incentive)", "type": "money", "advanced": true },
    { "key": "otherDeductions", "label": "Other authorised deductions (LWF, advance)", "type": "money", "advanced": true },
    { "key": "paidOn", "label": "Paid on", "type": "date", "advanced": true }
  ]
}
---
**Wage slip for {{payslip.period}}**

{{company.name}}
{{company.address}}

| Employee | {{personName}} | Employee code | {{employeeCode}} |
|---|---|---|---|
| Designation | {{designation}} | Date of joining | {{joiningDate|date}} |
| PAN | {{pan}} | UAN | {{uan}} |
| ESI number | {{esiNo|or:Not applicable}} | Bank account | {{bankAccount|or:As on record}} |
| Days in month | {{payslip.days}} | Paid days | {{payslip.paidDays}} (loss of pay {{payslip.lopDays}}) |

{{payslip.table}}

**Net pay: {{payslip.net}}** ({{payslip.netWords}})
{{#if paidOn}}Paid by bank transfer on {{paidOn|date}}.{{else}}Paid by bank transfer.{{/if}}

{{payslip.employerTable}}

{{#if payslip.tdsEstimated}}Income tax shown is estimated for tax year {{payslip.taxYear}}; the final amount depends on your declarations and is reconciled in your annual TDS certificate (Form 130).{{else}}Income tax is deducted under section 392 of the Income-tax Act, 2025 and will appear in your annual TDS certificate (Form 130).{{/if}} Rates used: PF, ESI and profession tax as on {{payslip.rulesCheckedOn}}.

This is a computer-generated wage slip and needs no signature if issued electronically.
