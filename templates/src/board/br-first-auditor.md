---json
{
  "title": "Appointment of first statutory auditor",
  "summary": "Appoint the company's first auditor within 30 days of incorporation.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · s.139(6) · Form ADT-1 (recommended)",
  "tags": ["auditor", "statutory auditor", "first auditor", "adt-1"],
  "signing": "board",
  "fieldSets": ["boardMeeting"],
  "fields": [
    { "key": "auditor", "label": "Audit firm", "required": true, "placeholder": "Rao & Associates, Chartered Accountants" },
    { "key": "frn", "label": "Firm registration number (FRN)", "required": true },
    { "key": "fee", "label": "Audit fee (optional)", "type": "money" }]
}
---
{{> board-head}}

**APPOINTMENT OF FIRST STATUTORY AUDITOR**

"**RESOLVED THAT** pursuant to Section 139(6) of the Companies Act, 2013 and the rules made thereunder, and having received their written consent and certificate of eligibility under Section 141, {{auditor}} (Firm Registration No. {{frn}}) be and are hereby appointed as the first Statutory Auditors of the Company, to hold office from the conclusion of this meeting until the conclusion of the first Annual General Meeting of the Company{{#if fee}}, at a remuneration of {{fee|money}} plus applicable taxes and out-of-pocket expenses{{else}}, at such remuneration as may be decided by the Board{{/if}}.

**RESOLVED FURTHER THAT** any director of the Company be and is hereby authorised to intimate the auditors of their appointment and file the necessary forms with the Registrar of Companies."

{{> board-foot}}
