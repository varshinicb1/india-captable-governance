---json
{
  "title": "Disclosure of interest by director (MBP-1 content)",
  "summary": "A director's disclosure of other companies, firms and bodies they are interested in. Due at the first board meeting of each year and on any change.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · s.184(1) · Rule 9(1)",
  "tags": ["mbp-1", "disclosure", "interest", "director"],
  "signing": "individual",
  "fields": [
    { "key": "director", "label": "Director", "type": "person", "roles": ["director"], "required": true },
    { "key": "director_din", "label": "DIN" },
    { "key": "interests", "label": "Interests (entity, nature of interest, shareholding %, date)", "type": "textarea", "required": true, "default": "None" }
  ]
}
---
Date: {{today|date}}

To,
The Board of Directors
{{company.name}}

**Subject: Notice of interest under Section 184(1)**

I, {{director}}{{#if director_din}} (DIN {{director_din}}){{/if}}, a director of {{company.name}}, give notice of my concern or interest in the following companies, bodies corporate, firms or other associations of individuals:

{{interests|list}}

I undertake to inform the Company of any change in the above within 30 days, or at the first board meeting held after the change.

______________________________
{{director}}
Place: {{company.city}}
