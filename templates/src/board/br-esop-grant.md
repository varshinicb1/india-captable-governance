---json
{
  "title": "Grant of ESOPs",
  "summary": "Approve option grants to named employees under an approved ESOP plan.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · s.62(1)(b) · Rule 12",
  "tags": ["esop", "grant", "options"],
  "signing": "board",
  "fieldSets": ["boardMeeting"],
  "fields": [
    { "key": "planName", "label": "Plan name", "default": "ESOP Plan 2026" },
    { "key": "grants", "label": "Grantees: name, designation, number of options", "type": "textarea", "required": true },
    { "key": "exercisePrice", "label": "Exercise price per option", "type": "money", "default": "10" }]
}
---
{{> board-head}}

**GRANT OF OPTIONS UNDER THE {{planName|upper}}**

"**RESOLVED THAT** pursuant to the {{planName}} approved by the members by special resolution and Section 62(1)(b) of the Companies Act, 2013, the Board hereby grants stock options at an exercise price of {{exercisePrice|money}} per option to the following eligible employees:

{{grants|list}}

**RESOLVED FURTHER THAT** the options shall vest as per the Plan, with no option vesting earlier than one year from today, and any director be authorised to issue grant letters, update the register of employee stock options in Form SH-6, and do all acts necessary."

{{> board-foot}}
