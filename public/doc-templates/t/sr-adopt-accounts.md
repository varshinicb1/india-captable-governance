---json
{"title":"Adoption of financial statements at AGM (ordinary resolution)","summary":"Members adopt the audited accounts, Board's report and auditor's report at the AGM.","docCategory":"cs","law":"Companies Act, 2013 · s.102(2)(a), s.129 · Forms AOC-4 and MGT-7/7A","tags":["agm","annual accounts","adoption","aoc-4","mgt-7"],"signing":"shareholders","fields":[{"key":"meetingType","label":"Meeting","type":"select","options":["Extra-ordinary General Meeting","Annual General Meeting"],"default":"Annual General Meeting"},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM"},{"key":"meetingPlace","label":"Venue","default":"=company.address"},{"key":"fyEnd","label":"Financial year ended","type":"date","required":true,"default":"2026-03-31"},{"key":"dividend","label":"Final dividend per share (optional)","type":"money","advanced":true}],"id":"sr-adopt-accounts","shelf":"shareholders"}
---
CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE MEMBERS OF {{company.name|upper}} AT THE {{meetingType|upper}} HELD ON {{meetingDate|date}} AT {{meetingTime}} AT {{meetingPlace}}

CIN: {{company.cin}}
Registered office: {{company.address}}

**ITEM 1: ADOPTION OF FINANCIAL STATEMENTS — ORDINARY RESOLUTION**

"**RESOLVED THAT** the audited financial statements of the Company for the financial year ended {{fyEnd|date}}, together with the reports of the Board of Directors and the Auditors thereon, as laid before this meeting, be and are hereby received, considered and adopted."
{{#if dividend}}
**ITEM 2: DECLARATION OF DIVIDEND — ORDINARY RESOLUTION**

"**RESOLVED THAT** a final dividend of {{dividend|money}} per equity share, as recommended by the Board, be and is hereby declared for the financial year ended {{fyEnd|date}}, and paid to members whose names appear in the register of members on the record date, within 30 days of this meeting."
{{/if}}
Note: file the financial statements in Form AOC-4 within 30 days, and the annual return in Form MGT-7 / MGT-7A within 60 days, of the AGM.

Certified true copy

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{meetingDate|date}}
