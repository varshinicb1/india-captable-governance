---json
{
  "title": "Director's resignation letter",
  "summary": "A director resigns from the board; the company then files DIR-12 and the director may file DIR-11.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · s.168",
  "tags": ["resignation", "director", "dir-11", "cessation"],
  "signing": "individual",
  "fields": [
    { "key": "director", "label": "Director", "type": "person", "roles": ["director"], "required": true },
    { "key": "director_din", "label": "DIN", "required": true },
    { "key": "effectiveFrom", "label": "Effective from", "type": "date", "default": "today" },
    { "key": "reason", "label": "Reason (optional)", "default": "personal commitments" }
  ]
}
---
Date: {{today|date}}

To,
The Board of Directors
{{company.name}}
{{company.address}}

**Subject: Resignation from the office of director**

Dear Members of the Board,

I, {{director}} (DIN {{director_din}}), hereby resign from the office of director of {{company.name}} with effect from {{effectiveFrom|date}}{{#if reason}}, due to {{reason}}{{/if}}.

I request the Board to take note of my resignation and file the necessary forms with the Registrar of Companies. I confirm that I have no claim against the Company in respect of my office as director.

Thank you for the opportunity to serve on the Board.

Yours sincerely,

______________________________
{{director}}
DIN: {{director_din}}
