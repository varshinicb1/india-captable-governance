---json
{
  "title": "Notice and agenda of board meeting",
  "summary": "Call a board meeting with at least 7 days' notice, agenda and video-conferencing details.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · s.173(3) · Secretarial Standard SS-1",
  "tags": ["board meeting", "notice", "agenda", "ss-1"],
  "popular": true,
  "signing": "company",
  "fields": [
    { "key": "meetingNo", "label": "Meeting number", "placeholder": "3/2026-27" },
    { "key": "meetingDate", "label": "Meeting date", "type": "date", "required": true },
    { "key": "meetingTime", "label": "Time", "default": "11:00 AM" },
    { "key": "meetingPlace", "label": "Venue", "default": "=company.address" },
    { "key": "vcLink", "label": "Video conference link (optional)" },
    { "key": "agenda", "label": "Agenda items", "type": "textarea", "required": true, "default": "Leave of absence, if any\nConfirmation of minutes of the previous meeting\nNoting of disclosures of interest (MBP-1) and declarations (DIR-8)\nReview of compliance status\nAny other business with the permission of the Chair" },
    { "key": "directorsList", "label": "To (directors)", "type": "textarea", "default": "=directors" }
  ]
}
---
Date: {{today|date}}

To,
The Directors of {{company.name}}
{{directorsList|bullets}}

**NOTICE OF {{#if meetingNo}}BOARD MEETING NO. {{meetingNo}}{{else}}MEETING OF THE BOARD OF DIRECTORS{{/if}}**

Notice is hereby given under Section 173(3) of the Companies Act, 2013 that a meeting of the Board of Directors of {{company.name}} will be held on **{{meetingDate|date}} at {{meetingTime}}** at {{meetingPlace}}{{#if vcLink}}, with the facility to participate through video conferencing at {{vcLink}}{{/if}}.

**Agenda**
{{agenda|list}}

Notes on each agenda item are attached. Directors who wish to participate through video conferencing are requested to inform the Company in advance, so that the quorum and attendance can be recorded as required by the Companies (Meetings of Board and its Powers) Rules, 2014.

Please let us know if you will be unable to attend so that leave of absence may be recorded.

By order of the Board
For **{{company.name}}**

[[sign:{{signatory.name}}|{{signatory.title}}]]
