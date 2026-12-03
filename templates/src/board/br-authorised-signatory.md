---json
{
  "title": "Authorising a person for GST, tax, MCA or legal matters",
  "summary": "Authorise someone to sign and represent the company before GST, income tax, MCA, banks or courts.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · s.179",
  "tags": ["authorised signatory", "gst", "authority", "representation", "power"],
  "signing": "board",
  "popular": true,
  "fieldSets": ["boardMeeting"],
  "fields": [
    { "key": "person", "label": "Person authorised", "type": "person", "required": true },
    { "key": "person_title", "label": "Their designation" },
    { "key": "matters", "label": "Authorised for", "type": "textarea", "required": true, "default": "GST registration, returns and correspondence\nIncome tax and TDS matters, including digital signature\nMinistry of Corporate Affairs filings\nSigning contracts up to ₹10,00,000 per contract" }]
}
---
{{> board-head}}

**AUTHORISATION OF {{person|upper}}**

"**RESOLVED THAT** {{person}}{{#if person_title}}, {{person_title}}{{/if}} of the Company, be and is hereby authorised on behalf of the Company to:

{{matters|list}}

including signing applications, returns, forms, affidavits and correspondence, appearing before the relevant authorities, and using a digital signature certificate for these purposes.

**RESOLVED FURTHER THAT** this authority shall remain in force until revoked by the Board, and a copy of this resolution certified by a director be provided to any authority as evidence of it."

{{> board-foot}}
