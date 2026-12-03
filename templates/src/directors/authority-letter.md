---json
{
  "title": "Authority letter",
  "summary": "Authorise an employee or agent to represent the company for a specific task, such as a bank, GST office or courier.",
  "docCategory": "cs",
  "tags": ["authority letter", "authorisation", "representative", "letter of authority"],
  "popular": true,
  "signing": "company",
  "fields": [
    { "key": "to", "label": "Addressed to", "default": "To whomsoever it may concern" },
    { "key": "person", "label": "Person authorised", "type": "person", "required": true },
    { "key": "person_title", "label": "Their designation" },
    { "key": "idProof", "label": "Their ID (type and number)", "placeholder": "Aadhaar XXXX XXXX 1234" },
    { "key": "task", "label": "Authorised to", "type": "textarea", "required": true, "placeholder": "collect the company's GST registration certificate and sign the acknowledgement" },
    { "key": "validTill", "label": "Valid till", "type": "date" }
  ]
}
---
Date: {{today|date}}

{{to}}

**Subject: Letter of authority**

We, {{company.name}}, hereby authorise **{{person}}**{{#if person_title}}, {{person_title}}{{/if}}{{#if idProof}} ({{idProof}}){{/if}}, to {{task}} on behalf of the Company{{#if validTill}}. This authority is valid till {{validTill|date}}{{/if}}.

Specimen signature of {{person}}:

______________________________

{{> letter-sign}}
