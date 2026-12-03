---json
{
  "title": "Salary revision / increment letter",
  "summary": "Tell an employee about a raise or promotion, with the revised salary structure attached and the change in fixed pay shown.",
  "docCategory": "hr",
  "law": "Code on Wages 2019 · Code on Social Security 2020",
  "tags": ["increment", "appraisal", "raise", "promotion", "hike", "salary structure"],
  "popular": true,
  "signing": "company",
  "calc": "salary",
  "isNot": "Not a new contract: other terms of the appointment letter continue. The take-home figure is an estimate.",
  "review": "If the revision moves an employee across the ESI (₹21,000) or PF (₹25,000) ceilings, or changes the basic share, ask your CA to confirm contributions; ESI coverage continues to the end of the current contribution period.",
  "sources": ["Code on Wages 2019 s.2(y)", "ESI Act s.2(9) proviso", "PIB 2314111"],
  "fieldSets": ["employee", "salary"],
  "fields": [
    { "key": "refNo", "label": "Reference number", "advanced": true },
    { "key": "oldCtc", "label": "Current annual CTC", "type": "money", "required": true },
    { "key": "ctc", "label": "New annual CTC", "type": "money", "required": true, "default": "" },
    { "key": "newDesignation", "label": "New designation (if promoted)" },
    { "key": "effectiveFrom", "label": "Effective from", "type": "date", "default": "today" },
    { "key": "bonus", "label": "One-time bonus (optional)", "type": "money", "advanced": true },
    { "key": "esop", "label": "Additional stock options (optional)", "type": "number", "advanced": true }
  ]
}
---
{{#if refNo}}Ref: {{refNo}}
{{/if}}Date: {{today|date}}

**Private and confidential**

{{personName}}
{{designation}}

**Subject: Revision of compensation{{#if newDesignation}} and promotion{{/if}}**

Dear {{personName}},

In recognition of your performance and contribution, your annual cost to company is revised from {{oldCtc|money}} to **{{salary.ctc}}** ({{ctc|words}}) with effect from {{effectiveFrom|date}}. Your new fixed gross salary is {{salary.grossMonthly}} a month. The revised structure is in Annexure A.
{{#if newDesignation}}
You are also promoted to **{{newDesignation}}** from the same date.
{{/if}}{{#if bonus}}
You will also receive a one-time bonus of {{bonus|money}} with your next salary. It is taxable as salary and income tax will be deducted from it.
{{/if}}{{#if esop}}
Subject to approval by the Board or its compensation committee, you will be granted {{esop|num}} additional stock options under the Company's Employee Stock Option Plan, on the terms of a separate grant letter. Options vest no earlier than one year from grant.
{{/if}}
All other terms of your appointment remain unchanged.

Congratulations, and thank you for your work.

{{> letter-sign}}

Enclosure: Annexure A (revised salary structure)

{{salary.annexure}}
