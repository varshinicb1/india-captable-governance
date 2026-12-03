---json
{"title":"Approval of financial statements and Board's report","summary":"Approve the year's audited accounts and Board's report, and call the AGM.","docCategory":"cs","law":"Companies Act, 2013 · ss.134, 96, 101","tags":["annual accounts","financial statements","board report","agm"],"signing":"board","popular":true,"fields":[{"key":"passedBy","label":"How was it passed?","type":"select","options":["Board meeting","Circular resolution (Section 175)"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM","showIf":"passedBy=Board meeting"},{"key":"meetingPlace","label":"Venue","default":"=company.address","showIf":"passedBy=Board meeting","help":"Write 'through video conferencing' if held online."},{"key":"fyEnd","label":"Financial year ended","type":"date","required":true,"default":"2026-03-31"},{"key":"agmDate","label":"AGM date","type":"date","required":true},{"key":"agmTime","label":"AGM time","default":"11:00 AM"},{"key":"agmPlace","label":"AGM venue","default":"=company.address"}],"id":"br-financial-statements","shelf":"board"}
---
{{#if passedBy == "Board meeting"}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} AT ITS MEETING HELD ON {{meetingDate|date}} AT {{meetingTime}} AT {{meetingPlace}}{{else}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} BY CIRCULATION UNDER SECTION 175 OF THE COMPANIES ACT, 2013, DEEMED PASSED ON {{meetingDate|date}}{{/if}}

CIN: {{company.cin}}
Registered office: {{company.address}}

**APPROVAL OF AUDITED FINANCIAL STATEMENTS AND BOARD'S REPORT FOR THE YEAR ENDED {{fyEnd|date|upper}}**

"**RESOLVED THAT** pursuant to Section 134 of the Companies Act, 2013, the audited financial statements of the Company for the financial year ended {{fyEnd|date}}, comprising the balance sheet, statement of profit and loss, cash flow statement (where applicable) and notes, together with the Auditors' Report, as placed before the Board, be and are hereby approved, and any two directors (or one director where the Company is a one person company) be authorised to sign them on behalf of the Board.

**RESOLVED FURTHER THAT** the Board's Report for the said year, as placed before the meeting, be and is hereby approved and the Chairperson (or any director) be authorised to sign it.

**RESOLVED FURTHER THAT** the Annual General Meeting of the Company be held on {{agmDate|date}} at {{agmTime}} at {{agmPlace}}, and the draft notice convening the meeting, as placed before the Board, be and is hereby approved; and any director be authorised to send the notice to all members, directors and auditors at least 21 clear days before the meeting, or on shorter notice with consent under Section 101(1)."

Certified true copy

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{meetingDate|date}}
