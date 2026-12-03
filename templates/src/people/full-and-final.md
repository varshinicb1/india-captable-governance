---json
{
  "title": "Full and final settlement statement",
  "summary": "Work out and record an exiting employee's final dues: unpaid salary, leave encashment, notice pay or recovery, gratuity, bonus, recoveries and TDS, with the legal payment deadlines.",
  "docCategory": "hr",
  "law": "Code on Wages 2019 s.17(2), s.18 · Code on Social Security 2020 s.53–56 · Income-tax Act 2025",
  "tags": ["full and final", "f&f", "fnf", "exit", "settlement", "gratuity", "leave encashment", "notice pay"],
  "popular": true,
  "signing": "both",
  "calc": "fnf",
  "isNot": "Not a release or waiver of the employee's statutory rights: gratuity, PF and wages cannot be waived by signing this. PF withdrawal or transfer is done by the employee online, not through this statement.",
  "review": "Ask your CA to compute TDS on the settlement (leave encashment, notice pay and gratuity are salary income; gratuity up to ₹20 lakh and leave encashment up to ₹25 lakh on retirement or resignation are exempt for non-government staff). Get a lawyer's view before recovering notice pay or any amount the employee disputes.",
  "unsettled": "Recovery of unserved notice pay from final wages is contested: the Code on Wages lists the deductions allowed, and notice pay is not one of them. Recover it only if the appointment letter provides for it and show it openly here. Some High Courts count 4 years and 240 days as 5 years for gratuity.",
  "sources": ["Code on Wages 2019 s.17(2) (2 working days), s.18", "Code on Social Security 2020 s.53 (gratuity), s.56 (30 days)", "Payment of Gratuity Act 1972 s.4", "Income-tax Act 2025 (exemptions for gratuity and leave encashment)"],
  "fieldSets": ["employee", "salary"],
  "fields": [
    { "key": "employeeCode", "label": "Employee code", "advanced": true },
    { "key": "joiningDate", "label": "Date of joining", "type": "date", "required": true },
    { "key": "lastDay", "label": "Last working day", "type": "date", "required": true, "default": "today" },
    { "key": "separation", "label": "Reason for leaving", "type": "select", "options": ["Resignation", "Termination by the Company", "Retirement", "End of fixed-term contract", "Death or disablement"] },
    { "key": "unpaidDays", "label": "Days worked in the last month not yet paid", "type": "number", "default": "0" },
    { "key": "leaveDays", "label": "Earned leave days to encash", "type": "number", "default": "0" },
    { "key": "leaveBasis", "label": "Leave encashment per day", "type": "select", "options": ["Basic ÷ 26", "Basic ÷ 30", "Gross ÷ 30"], "help": "Use the basis in your leave policy." },
    { "key": "noticeRequired", "label": "Notice period required (days)", "type": "number", "default": "60" },
    { "key": "noticeServed", "label": "Notice actually served (days)", "type": "number", "default": "60" },
    { "key": "recoverShortNotice", "label": "Recover pay for unserved notice", "type": "toggle", "default": "no", "help": "Only if the appointment letter allows it." },
    { "key": "fixedTerm", "label": "Fixed-term employee", "type": "toggle", "default": "no", "advanced": true },
    { "key": "bonusDue", "label": "Bonus or variable pay due", "type": "money", "advanced": true },
    { "key": "otherEarnings", "label": "Other dues (reimbursements, arrears)", "type": "money", "advanced": true },
    { "key": "otherRecoveries", "label": "Recoveries (advances, unreturned assets)", "type": "money", "advanced": true },
    { "key": "tds", "label": "TDS on the settlement", "type": "money" }
  ]
}
---
Date: {{today|date}}

**Full and final settlement statement**

| Employee | {{personName}} | Employee code | {{employeeCode}} |
|---|---|---|---|
| Designation | {{designation}} | Reason for leaving | {{separation}} |
| Date of joining | {{joiningDate|date}} | Last working day | {{lastDay|date}} |

{{fnf.table}}

{{#if fnf.recoverable}}**Net amount recoverable from the employee: {{fnf.net}}** ({{fnf.netWords}}). The Company will recover this only with the employee's written agreement and will not hold back the relieving letter for it.{{else}}**Net amount payable: {{fnf.net}}** ({{fnf.netWords}}).{{/if}}

{{fnf.gratuityLine}}

**Payment deadlines.** Final wages are due by {{fnf.wagesDueBy|date}} (two working days after the last working day, Code on Wages, 2019, s.17(2)). Gratuity, if payable, is due by {{fnf.gratuityDueBy|date}} (within 30 days). Provident fund is withdrawn or transferred by the employee online through the EPFO member portal; the Company will approve the exit date in the EPFO records.

Prepared by: ______________________________   Checked by: ______________________________


[[sign:{{signatory.name}}|{{signatory.title}}]]

**Employee's acknowledgement**
I have received this statement. Signing it does not waive any statutory right.

______________________________
{{personName}}
Date:
