---json
{
  "title": "ESOP grant letter",
  "summary": "Grant stock options to an employee or director under your ESOP plan, with vesting and exercise terms.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 s.62(1)(b) · Companies (Share Capital and Debentures) Rules, 2014, Rule 12",
  "tags": ["esop", "options", "grant", "stock options", "vesting"],
  "popular": true,
  "signing": "both",
  "fields": [
    { "key": "grantee", "label": "Employee", "type": "person", "required": true },
    { "key": "grantee_title", "label": "Designation" },
    { "key": "planName", "label": "Plan name", "default": "ESOP Plan 2026" },
    { "key": "options", "label": "Number of options", "type": "number", "required": true, "default": "10000" },
    { "key": "exercisePrice", "label": "Exercise price per option", "type": "money", "required": true, "default": "10" },
    { "key": "grantDate", "label": "Grant date", "type": "date", "default": "today" },
    { "key": "vestYears", "label": "Vesting period (years)", "type": "number", "default": "4" },
    { "key": "cliffMonths", "label": "Cliff (months, minimum 12 by law)", "type": "number", "default": "12" },
    { "key": "exerciseYears", "label": "Exercise window after leaving (years)", "type": "number", "default": "5", "advanced": true }
  ]
}
---
Date: {{grantDate|date}}

**PRIVATE AND CONFIDENTIAL**

{{grantee}}
{{grantee_title}}

**Subject: Grant of stock options under the {{planName}}**

Dear {{grantee}},

We are pleased to inform you that the Board of {{company.name}} has granted you stock options under the {{planName}} (the "Plan"), approved by the shareholders by special resolution under Section 62(1)(b) of the Companies Act, 2013, on the following terms.

• Number of options: **{{options|num}}** ({{options|numwords}})
• Each option entitles you to one equity share of the Company.
• Exercise price: {{exercisePrice|money}} per option
• Grant date: {{grantDate|date}}
• Vesting: over {{vestYears|or:4}} years. {{#if cliffMonths}}{{cliffMonths}}-month cliff, after which the options for the cliff period vest; the balance vests in equal monthly or quarterly instalments as per the Plan.{{/if}} As required by law, no option vests earlier than one year from the grant date.
• Exercise: vested options may be exercised in the manner set out in the Plan. If you leave the Company, vested options may be exercised within {{exerciseYears|or:5}} years (or the earlier period in the Plan); unvested options lapse.
• Lock-in and transfer: options are personal to you and cannot be transferred, pledged or otherwise dealt with. Shares on exercise are subject to the Articles and any shareholders' agreement.

**Tax.** The difference between the fair market value on exercise and the exercise price is taxed as a perquisite under the income-tax law, and the Company will deduct tax as required. Eligible start-ups may allow deferral of this tax as provided in the law. Please seek your own tax advice.

This letter is subject to the Plan, which prevails in case of conflict. Please sign below to accept the grant within 30 days, failing which it will lapse.

{{> letter-sign}}

**Acceptance**
I accept the options on the terms of this letter and the Plan.

______________________________
{{grantee}}
Date:
