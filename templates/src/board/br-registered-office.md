---json
{
  "title": "Shift of registered office (same city)",
  "summary": "Move the registered office within the same city, town or village, and file INC-22.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · s.12(4) · Rule 27 · Form INC-22 within 30 days",
  "tags": [
    "registered office",
    "address change",
    "inc-22",
    "shift"
  ],
  "signing": "board",
  "fieldSets": [
    "boardMeeting"
  ],
  "fields": [
    {
      "key": "newAddress",
      "label": "New registered office address",
      "type": "textarea",
      "required": true
    },
    {
      "key": "effectiveFrom",
      "label": "With effect from",
      "type": "date",
      "default": "today"
    }
  ],
  "review": "This resolution covers a move within the same city, town or village only. Moving to another city in the same State needs a special resolution (s.12(5)); moving within the State to another ROC's jurisdiction needs Regional Director approval (s.13(5)); moving to another State needs a special resolution and Central Government approval (s.13(4))."
}
---
{{> board-head}}

**SHIFTING OF REGISTERED OFFICE WITHIN THE LOCAL LIMITS OF THE CITY**

"**RESOLVED THAT** pursuant to Section 12 of the Companies Act, 2013 and the rules made thereunder, the registered office of the Company be shifted from {{company.address}} to {{newAddress}}, within the local limits of the same city, town or village, with effect from {{effectiveFrom|date}}.

**RESOLVED FURTHER THAT** any director of the Company be and is hereby authorised to file Form INC-22 with the Registrar of Companies within 30 days, update the address on the Company's letterhead, website, GST, PAN and bank records, and do all acts necessary to give effect to this resolution."

{{> board-foot}}
