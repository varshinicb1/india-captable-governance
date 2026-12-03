---json
{"title":"Acceptance of director's resignation","summary":"Take note of a director's resignation and file DIR-12.","docCategory":"cs","law":"Companies Act, 2013 · s.168 · Form DIR-12 within 30 days","tags":["director","resignation","cessation","dir-12","dir-11"],"signing":"board","fields":[{"key":"passedBy","label":"How was it passed?","type":"select","options":["Board meeting","Circular resolution (Section 175)"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM","showIf":"passedBy=Board meeting"},{"key":"meetingPlace","label":"Venue","default":"=company.address","showIf":"passedBy=Board meeting","help":"Write 'through video conferencing' if held online."},{"key":"director","label":"Resigning director","type":"person","roles":["director"],"required":true},{"key":"director_din","label":"Their DIN","required":true},{"key":"letterDate","label":"Resignation letter dated","type":"date","required":true},{"key":"effectiveFrom","label":"Resignation effective from","type":"date","default":"today"}],"id":"br-director-resignation","shelf":"board"}
---
{{#if passedBy == "Board meeting"}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} AT ITS MEETING HELD ON {{meetingDate|date}} AT {{meetingTime}} AT {{meetingPlace}}{{else}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} BY CIRCULATION UNDER SECTION 175 OF THE COMPANIES ACT, 2013, DEEMED PASSED ON {{meetingDate|date}}{{/if}}

CIN: {{company.cin}}
Registered office: {{company.address}}

**RESIGNATION OF {{director|upper}} FROM THE BOARD**

"**RESOLVED THAT** pursuant to Section 168 of the Companies Act, 2013 and the rules made thereunder, the Board takes note of the resignation of {{director}} (DIN: {{director_din}}) as a Director of the Company, tendered by letter dated {{letterDate|date}}, with effect from {{effectiveFrom|date}}, and places on record its appreciation of the valuable contribution made by {{director}} during their tenure.

**RESOLVED FURTHER THAT** any other director of the Company be and is hereby authorised to file Form DIR-12 with the Registrar of Companies within 30 days, update the register of directors and key managerial personnel, and inform the Company's bankers and other authorities as required."

Certified true copy

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{meetingDate|date}}
