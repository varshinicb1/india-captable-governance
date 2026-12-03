---json
{"title":"Shift of registered office (same city)","summary":"Move the registered office within the same city, town or village, and file INC-22.","docCategory":"cs","law":"Companies Act, 2013 · s.12(4) · Rule 27 · Form INC-22 within 30 days","tags":["registered office","address change","inc-22","shift"],"signing":"board","fields":[{"key":"passedBy","label":"How was it passed?","type":"select","options":["Board meeting","Circular resolution (Section 175)"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM","showIf":"passedBy=Board meeting"},{"key":"meetingPlace","label":"Venue","default":"=company.address","showIf":"passedBy=Board meeting","help":"Write 'through video conferencing' if held online."},{"key":"newAddress","label":"New registered office address","type":"textarea","required":true},{"key":"effectiveFrom","label":"With effect from","type":"date","default":"today"}],"review":"This resolution covers a move within the same city, town or village only. Moving to another city in the same State needs a special resolution (s.12(5)); moving within the State to another ROC's jurisdiction needs Regional Director approval (s.13(5)); moving to another State needs a special resolution and Central Government approval (s.13(4)).","id":"br-registered-office","shelf":"board"}
---
{{#if passedBy == "Board meeting"}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} AT ITS MEETING HELD ON {{meetingDate|date}} AT {{meetingTime}} AT {{meetingPlace}}{{else}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} BY CIRCULATION UNDER SECTION 175 OF THE COMPANIES ACT, 2013, DEEMED PASSED ON {{meetingDate|date}}{{/if}}

CIN: {{company.cin}}
Registered office: {{company.address}}

**SHIFTING OF REGISTERED OFFICE WITHIN THE LOCAL LIMITS OF THE CITY**

"**RESOLVED THAT** pursuant to Section 12 of the Companies Act, 2013 and the rules made thereunder, the registered office of the Company be shifted from {{company.address}} to {{newAddress}}, within the local limits of the same city, town or village, with effect from {{effectiveFrom|date}}.

**RESOLVED FURTHER THAT** any director of the Company be and is hereby authorised to file Form INC-22 with the Registrar of Companies within 30 days, update the address on the Company's letterhead, website, GST, PAN and bank records, and do all acts necessary to give effect to this resolution."

Certified true copy

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{meetingDate|date}}
