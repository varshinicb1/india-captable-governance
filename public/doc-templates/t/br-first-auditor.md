---json
{"title":"Appointment of first statutory auditor","summary":"Appoint the company's first auditor within 30 days of incorporation.","docCategory":"cs","law":"Companies Act, 2013 · s.139(6) · Form ADT-1 (recommended)","tags":["auditor","statutory auditor","first auditor","adt-1"],"signing":"board","fields":[{"key":"passedBy","label":"How was it passed?","type":"select","options":["Board meeting","Circular resolution (Section 175)"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM","showIf":"passedBy=Board meeting"},{"key":"meetingPlace","label":"Venue","default":"=company.address","showIf":"passedBy=Board meeting","help":"Write 'through video conferencing' if held online."},{"key":"auditor","label":"Audit firm","required":true,"placeholder":"Rao & Associates, Chartered Accountants"},{"key":"frn","label":"Firm registration number (FRN)","required":true},{"key":"fee","label":"Audit fee (optional)","type":"money"}],"id":"br-first-auditor","shelf":"board"}
---
{{#if passedBy == "Board meeting"}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} AT ITS MEETING HELD ON {{meetingDate|date}} AT {{meetingTime}} AT {{meetingPlace}}{{else}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} BY CIRCULATION UNDER SECTION 175 OF THE COMPANIES ACT, 2013, DEEMED PASSED ON {{meetingDate|date}}{{/if}}

CIN: {{company.cin}}
Registered office: {{company.address}}

**APPOINTMENT OF FIRST STATUTORY AUDITOR**

"**RESOLVED THAT** pursuant to Section 139(6) of the Companies Act, 2013 and the rules made thereunder, and having received their written consent and certificate of eligibility under Section 141, {{auditor}} (Firm Registration No. {{frn}}) be and are hereby appointed as the first Statutory Auditors of the Company, to hold office from the conclusion of this meeting until the conclusion of the first Annual General Meeting of the Company{{#if fee}}, at a remuneration of {{fee|money}} plus applicable taxes and out-of-pocket expenses{{else}}, at such remuneration as may be decided by the Board{{/if}}.

**RESOLVED FURTHER THAT** any director of the Company be and is hereby authorised to intimate the auditors of their appointment and file the necessary forms with the Registrar of Companies."

Certified true copy

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{meetingDate|date}}
