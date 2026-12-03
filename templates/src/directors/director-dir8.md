---json
{
  "title": "Declaration of non-disqualification (DIR-8 content)",
  "summary": "A director's yearly declaration that they are not disqualified under s.164.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · s.164(2) · Rule 14(1)",
  "tags": ["dir-8", "disqualification", "director", "declaration"],
  "signing": "individual",
  "fields": [
    { "key": "director", "label": "Director", "type": "person", "roles": ["director"], "required": true },
    { "key": "director_din", "label": "DIN", "required": true }
  ]
}
---
Date: {{today|date}}

To,
The Board of Directors
{{company.name}}

**Subject: Intimation by director under Section 164(2)**

I, {{director}} (DIN {{director_din}}), a director of {{company.name}}, hereby give notice that I am not disqualified from being appointed or continuing as a director under Section 164(2) of the Companies Act, 2013. In particular, none of the companies in which I am or was a director in the preceding five years has:

(a) not filed its financial statements or annual returns for any continuous period of three financial years; or

(b) failed to repay deposits accepted, redeem debentures on the due date, pay interest due thereon, or pay any dividend declared, for one year or more.

______________________________
{{director}}
DIN: {{director_din}}
Place: {{company.city}}
