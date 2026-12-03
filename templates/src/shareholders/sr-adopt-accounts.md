---json
{
  "title": "Adoption of financial statements at AGM (ordinary resolution)",
  "summary": "Members adopt the audited accounts, Board's report and auditor's report at the AGM.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · s.102(2)(a), s.129 · Forms AOC-4 and MGT-7/7A",
  "tags": ["agm", "annual accounts", "adoption", "aoc-4", "mgt-7"],
  "signing": "shareholders",
  "fieldSets": ["generalMeeting"],
  "fields": [
    { "key": "meetingType", "default": "Annual General Meeting" },
    { "key": "fyEnd", "label": "Financial year ended", "type": "date", "required": true, "default": "2026-03-31" },
    { "key": "dividend", "label": "Final dividend per share (optional)", "type": "money", "advanced": true }]
}
---
{{> sh-head}}

**ITEM 1: ADOPTION OF FINANCIAL STATEMENTS — ORDINARY RESOLUTION**

"**RESOLVED THAT** the audited financial statements of the Company for the financial year ended {{fyEnd|date}}, together with the reports of the Board of Directors and the Auditors thereon, as laid before this meeting, be and are hereby received, considered and adopted."
{{#if dividend}}
**ITEM 2: DECLARATION OF DIVIDEND — ORDINARY RESOLUTION**

"**RESOLVED THAT** a final dividend of {{dividend|money}} per equity share, as recommended by the Board, be and is hereby declared for the financial year ended {{fyEnd|date}}, and paid to members whose names appear in the register of members on the record date, within 30 days of this meeting."
{{/if}}
Note: file the financial statements in Form AOC-4 within 30 days, and the annual return in Form MGT-7 / MGT-7A within 60 days, of the AGM.

{{> sh-foot}}
