---json
{
  "title": "Minutes of board meeting",
  "summary": "Record a board meeting: attendance, quorum, each item and the resolutions passed.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · s.118 · Secretarial Standard SS-1",
  "tags": ["minutes", "board meeting", "ss-1"],
  "popular": true,
  "signing": "company",
  "fields": [
    { "key": "meetingNo", "label": "Meeting number", "placeholder": "3/2026-27" },
    { "key": "meetingDate", "label": "Meeting date", "type": "date", "required": true, "default": "today" },
    { "key": "startTime", "label": "Started at", "default": "11:00 AM" },
    { "key": "endTime", "label": "Ended at", "default": "12:30 PM" },
    { "key": "meetingPlace", "label": "Venue", "default": "=company.address" },
    { "key": "chair", "label": "Chairperson", "type": "person", "roles": ["director"], "default": "=boardChair" },
    { "key": "present", "label": "Directors present", "type": "textarea", "default": "=directors" },
    { "key": "viaVc", "label": "Of whom, through video conference", "type": "textarea" },
    { "key": "inAttendance", "label": "In attendance (invitees, CS)", "type": "textarea" },
    { "key": "leave", "label": "Leave of absence granted to", "type": "textarea" },
    { "key": "items", "label": "Business transacted (item: decision)", "type": "textarea", "required": true, "default": "Confirmation of minutes: The minutes of the previous meeting were confirmed and signed.\nDisclosures: The Board noted the disclosures of interest in Form MBP-1 received from the directors." }
  ]
}
---
MINUTES OF {{#if meetingNo}}MEETING NO. {{meetingNo}} OF {{/if}}THE BOARD OF DIRECTORS OF {{company.name|upper}} HELD ON {{meetingDate|date|upper}} AT {{startTime}} AT {{meetingPlace|upper}}

CIN: {{company.cin}}

**Present**
{{present|bullets}}
{{#if viaVc}}
Participated through video conferencing:
{{viaVc|bullets}}
{{/if}}{{#if inAttendance}}
**In attendance**
{{inAttendance|bullets}}
{{/if}}
**1. Chairperson**
{{chair}} took the chair and welcomed the directors.

**2. Quorum**
The requisite quorum under Section 174 of the Companies Act, 2013 being present throughout, the Chairperson called the meeting to order.
{{#if leave}}
**3. Leave of absence**
Leave of absence was granted to:
{{leave|bullets}}
{{/if}}
**Business transacted**
{{items|list}}

**Vote of thanks**
There being no other business, the meeting concluded at {{endTime}} with a vote of thanks to the Chair.

Date of entry in the minute book: ______________
Place: {{company.city}}

______________________________
{{chair}}
Chairperson

(Minutes to be signed by the Chairperson of this meeting or of the next meeting, within 30 days, and every page initialled, as required by SS-1.)
