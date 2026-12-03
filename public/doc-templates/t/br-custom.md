---json
{"title":"Board resolution (write your own)","summary":"Any board resolution in the standard certified-true-copy format. Type the operative text; the rest is filled in.","docCategory":"cs","law":"Companies Act, 2013 · s.179","tags":["board resolution","custom","general"],"signing":"board","popular":true,"fields":[{"key":"passedBy","label":"How was it passed?","type":"select","options":["Board meeting","Circular resolution (Section 175)"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM","showIf":"passedBy=Board meeting"},{"key":"meetingPlace","label":"Venue","default":"=company.address","showIf":"passedBy=Board meeting","help":"Write 'through video conferencing' if held online."},{"key":"subject","label":"Subject","required":true,"placeholder":"Approval of annual budget for FY 2026-27"},{"key":"preamble","label":"Background (optional)","type":"textarea"},{"key":"resolution","label":"Resolution text","type":"textarea","required":true,"placeholder":"the annual budget for FY 2026-27 as placed before the Board be and is hereby approved"},{"key":"authorise","label":"Authorise someone to act on it","type":"person","roles":["director","company-secretary"]}],"id":"br-custom","shelf":"board"}
---
{{#if passedBy == "Board meeting"}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} AT ITS MEETING HELD ON {{meetingDate|date}} AT {{meetingTime}} AT {{meetingPlace}}{{else}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} BY CIRCULATION UNDER SECTION 175 OF THE COMPANIES ACT, 2013, DEEMED PASSED ON {{meetingDate|date}}{{/if}}

CIN: {{company.cin}}
Registered office: {{company.address}}

**{{subject|upper}}**
{{#if preamble}}
{{preamble}}
{{/if}}
"**RESOLVED THAT** {{resolution}}.
{{#if authorise}}
**RESOLVED FURTHER THAT** {{authorise}}{{#if authorise_title}}, {{authorise_title}}{{/if}}, be and is hereby authorised to sign all documents and do all acts, deeds and things necessary to give effect to this resolution."{{else}}"{{/if}}

Certified true copy

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{meetingDate|date}}
