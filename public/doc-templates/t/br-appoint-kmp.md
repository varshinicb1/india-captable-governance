---json
{"title":"Appointment of company secretary / CFO / KMP","summary":"Appoint a company secretary, CFO or other key managerial person and file DIR-12.","docCategory":"cs","law":"Companies Act, 2013 · s.203 · Form DIR-12 within 30 days","tags":["company secretary","cfo","kmp","key managerial personnel","ceo"],"signing":"board","fields":[{"key":"passedBy","label":"How was it passed?","type":"select","options":["Board meeting","Circular resolution (Section 175)"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM","showIf":"passedBy=Board meeting"},{"key":"meetingPlace","label":"Venue","default":"=company.address","showIf":"passedBy=Board meeting","help":"Write 'through video conferencing' if held online."},{"key":"person","label":"Person appointed","type":"person","required":true},{"key":"position","label":"Position","type":"select","options":["Company Secretary","Chief Financial Officer","Chief Executive Officer","Manager"]},{"key":"membership","label":"ICSI membership no. (for a CS) / PAN","advanced":true},{"key":"effectiveFrom","label":"With effect from","type":"date","default":"today"},{"key":"remuneration","label":"Annual remuneration","type":"money"}],"id":"br-appoint-kmp","shelf":"board"}
---
{{#if passedBy == "Board meeting"}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} AT ITS MEETING HELD ON {{meetingDate|date}} AT {{meetingTime}} AT {{meetingPlace}}{{else}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} BY CIRCULATION UNDER SECTION 175 OF THE COMPANIES ACT, 2013, DEEMED PASSED ON {{meetingDate|date}}{{/if}}

CIN: {{company.cin}}
Registered office: {{company.address}}

**APPOINTMENT OF {{person|upper}} AS {{position|upper}}**

"**RESOLVED THAT** pursuant to Section 203 of the Companies Act, 2013 and the rules made thereunder, {{person}}{{#if membership}} ({{membership}}){{/if}} be and is hereby appointed as the {{position}} of the Company with effect from {{effectiveFrom|date}}{{#if remuneration}}, at an annual remuneration of {{remuneration|money}}{{/if}}, on the terms of the appointment letter placed before the Board.

**RESOLVED FURTHER THAT** any director of the Company be authorised to file Form DIR-12 with the Registrar of Companies within 30 days, update the register of directors and key managerial personnel, and do all acts necessary to give effect to this resolution."

Certified true copy

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{meetingDate|date}}
