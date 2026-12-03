---json
{
  "title": "Approval of borrowing",
  "summary": "Approve a loan or credit facility from a bank, NBFC or director.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · ss.179(3)(d), 180(1)(c)",
  "tags": ["borrowing", "loan", "credit facility", "debt", "venture debt"],
  "signing": "board",
  "fieldSets": ["boardMeeting"],
  "fields": [
    { "key": "lender", "label": "Lender", "required": true },
    { "key": "amount", "label": "Amount", "type": "money", "required": true },
    { "key": "purpose", "label": "Purpose", "default": "working capital and general corporate purposes" },
    { "key": "secured", "label": "Secured by a charge on company assets", "type": "toggle", "default": "no" },
    { "key": "signer", "label": "Authorised to sign", "type": "person", "roles": ["director"] }]
}
---
{{> board-head}}

**APPROVAL OF BORROWING OF {{amount|money}} FROM {{lender|upper}}**

"**RESOLVED THAT** pursuant to Section 179(3)(d) of the Companies Act, 2013 and within the limits approved by the members under Section 180(1)(c) (where applicable), the Board approves borrowing up to {{amount|money}} ({{amount|words}}) from {{lender}} for {{purpose}}, on the terms set out in the sanction letter placed before the Board.
{{#if secured}}
**RESOLVED FURTHER THAT** the Company create a charge over its assets in favour of {{lender}} as security for the borrowing, and file Form CHG-1 with the Registrar of Companies within 30 days of its creation.
{{/if}}
**RESOLVED FURTHER THAT** {{signer|or:any director of the Company}} be and is hereby authorised to sign the loan agreement, security documents and other papers, and do all acts necessary to give effect to this resolution."

{{> board-foot}}
