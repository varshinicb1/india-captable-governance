---json
{"title":"Grant of ESOPs","summary":"Approve option grants to named employees under an approved ESOP plan.","docCategory":"cs","law":"Companies Act, 2013 · s.62(1)(b) · Rule 12","tags":["esop","grant","options"],"signing":"board","fields":[{"key":"passedBy","label":"How was it passed?","type":"select","options":["Board meeting","Circular resolution (Section 175)"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM","showIf":"passedBy=Board meeting"},{"key":"meetingPlace","label":"Venue","default":"=company.address","showIf":"passedBy=Board meeting","help":"Write 'through video conferencing' if held online."},{"key":"planName","label":"Plan name","default":"ESOP Plan 2026"},{"key":"grants","label":"Grantees: name, designation, number of options","type":"textarea","required":true},{"key":"exercisePrice","label":"Exercise price per option","type":"money","default":"10"}],"id":"br-esop-grant","shelf":"board"}
---
{{#if passedBy == "Board meeting"}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} AT ITS MEETING HELD ON {{meetingDate|date}} AT {{meetingTime}} AT {{meetingPlace}}{{else}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} BY CIRCULATION UNDER SECTION 175 OF THE COMPANIES ACT, 2013, DEEMED PASSED ON {{meetingDate|date}}{{/if}}

CIN: {{company.cin}}
Registered office: {{company.address}}

**GRANT OF OPTIONS UNDER THE {{planName|upper}}**

"**RESOLVED THAT** pursuant to the {{planName}} approved by the members by special resolution and Section 62(1)(b) of the Companies Act, 2013, the Board hereby grants stock options at an exercise price of {{exercisePrice|money}} per option to the following eligible employees:

{{grants|list}}

**RESOLVED FURTHER THAT** the options shall vest as per the Plan, with no option vesting earlier than one year from today, and any director be authorised to issue grant letters, update the register of employee stock options in Form SH-6, and do all acts necessary."

Certified true copy

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{meetingDate|date}}
