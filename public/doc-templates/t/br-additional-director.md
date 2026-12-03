---json
{"title":"Appointment of additional director","summary":"Appoint a new director until the next AGM, after taking their DIR-2 consent and DIR-8 declaration.","docCategory":"cs","law":"Companies Act, 2013 · ss.152, 161 · Form DIR-12 within 30 days","tags":["director","appointment","additional director","dir-12"],"signing":"board","popular":true,"fields":[{"key":"passedBy","label":"How was it passed?","type":"select","options":["Board meeting","Circular resolution (Section 175)"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM","showIf":"passedBy=Board meeting"},{"key":"meetingPlace","label":"Venue","default":"=company.address","showIf":"passedBy=Board meeting","help":"Write 'through video conferencing' if held online."},{"key":"director","label":"New director","type":"person","required":true},{"key":"director_din","label":"Their DIN","required":true},{"key":"category","label":"Category","type":"select","options":["Executive","Non-executive","Independent","Nominee"]},{"key":"nominatedBy","label":"Nominated by","showIf":"category=Nominee"},{"key":"effectiveFrom","label":"With effect from","type":"date","default":"today"}],"id":"br-additional-director","shelf":"board"}
---
{{#if passedBy == "Board meeting"}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} AT ITS MEETING HELD ON {{meetingDate|date}} AT {{meetingTime}} AT {{meetingPlace}}{{else}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} BY CIRCULATION UNDER SECTION 175 OF THE COMPANIES ACT, 2013, DEEMED PASSED ON {{meetingDate|date}}{{/if}}

CIN: {{company.cin}}
Registered office: {{company.address}}

**APPOINTMENT OF {{director|upper}} AS AN ADDITIONAL DIRECTOR**

"**RESOLVED THAT** pursuant to Section 161(1) of the Companies Act, 2013, the Articles of Association of the Company and the rules made thereunder, and having received the consent in Form DIR-2 and the declaration in Form DIR-8 from {{director}} (DIN: {{director_din}}), {{director}} be and is hereby appointed as an Additional Director ({{category}}{{#if nominatedBy}}, nominee of {{nominatedBy}}{{/if}}) of the Company with effect from {{effectiveFrom|date}}, to hold office up to the date of the next Annual General Meeting of the Company or the last date on which the Annual General Meeting should have been held, whichever is earlier.

**RESOLVED FURTHER THAT** any director of the Company be and is hereby authorised to file Form DIR-12 with the Registrar of Companies within 30 days, update the register of directors and key managerial personnel, and do all acts necessary to give effect to this resolution."

Certified true copy

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{meetingDate|date}}
