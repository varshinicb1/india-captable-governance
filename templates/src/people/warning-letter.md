---json
{
  "title": "Show cause notice / warning letter",
  "summary": "Put a conduct or performance issue in writing and ask for an explanation. A fair process protects the company.",
  "docCategory": "hr",
  "law": "Principles of natural justice · Industrial Relations Code, 2020 standing orders (where applicable)",
  "tags": ["warning", "show cause", "disciplinary", "misconduct", "pip"],
  "signing": "company",
  "fieldSets": ["employee"],
  "fields": [
    { "key": "kind", "label": "Type", "type": "select", "options": ["Show cause notice", "Written warning"] },
    { "key": "incidents", "label": "What happened (dates and facts)", "type": "textarea", "required": true, "placeholder": "One fact per line" },
    { "key": "policy", "label": "Policy or rule breached", "placeholder": "Code of Conduct, clause 4 (attendance)" },
    { "key": "replyDays", "label": "Reply within (days)", "type": "number", "default": "3", "showIf": "kind=Show cause notice" }
  ]
}
---
Date: {{today|date}}

**STRICTLY CONFIDENTIAL**

{{personName}}
{{designation}}

**Subject: {{kind}}**

Dear {{personName}},

It has come to the Company's notice that:
{{incidents|list}}
{{#if policy}}
This conduct appears to be in breach of {{policy}}.
{{/if}}
{{#if kind == "Show cause notice"}}You are requested to explain in writing, within {{replyDays|or:3}} days of receiving this notice, why disciplinary action should not be taken against you. You may include any facts or documents you want us to consider, and you may ask for a meeting to be heard in person. If we do not receive a reply in time, the Company will decide on the basis of the information available.

This notice is not a finding of guilt. No decision will be taken until your reply has been considered.{{else}}This letter is a formal written warning, which will be kept on your file. We expect immediate and sustained improvement. Any repetition may lead to further disciplinary action, up to and including termination of employment, after due process.

If you want to respond to this warning, please do so in writing within 7 days and your response will be kept with it.{{/if}}

Please acknowledge receipt by signing the copy of this letter.

{{> letter-sign}}

Received:
______________________________
{{personName}}
Date:
