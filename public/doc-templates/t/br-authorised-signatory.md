---json
{"title":"Authorising a person for GST, tax, MCA or legal matters","summary":"Authorise someone to sign and represent the company before GST, income tax, MCA, banks or courts.","docCategory":"cs","law":"Companies Act, 2013 · s.179","tags":["authorised signatory","gst","authority","representation","power"],"signing":"board","popular":true,"fields":[{"key":"passedBy","label":"How was it passed?","type":"select","options":["Board meeting","Circular resolution (Section 175)"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM","showIf":"passedBy=Board meeting"},{"key":"meetingPlace","label":"Venue","default":"=company.address","showIf":"passedBy=Board meeting","help":"Write 'through video conferencing' if held online."},{"key":"person","label":"Person authorised","type":"person","required":true},{"key":"person_title","label":"Their designation"},{"key":"matters","label":"Authorised for","type":"textarea","required":true,"default":"GST registration, returns and correspondence\nIncome tax and TDS matters, including digital signature\nMinistry of Corporate Affairs filings\nSigning contracts up to ₹10,00,000 per contract"}],"id":"br-authorised-signatory","shelf":"board"}
---
{{#if passedBy == "Board meeting"}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} AT ITS MEETING HELD ON {{meetingDate|date}} AT {{meetingTime}} AT {{meetingPlace}}{{else}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} BY CIRCULATION UNDER SECTION 175 OF THE COMPANIES ACT, 2013, DEEMED PASSED ON {{meetingDate|date}}{{/if}}

CIN: {{company.cin}}
Registered office: {{company.address}}

**AUTHORISATION OF {{person|upper}}**

"**RESOLVED THAT** {{person}}{{#if person_title}}, {{person_title}}{{/if}} of the Company, be and is hereby authorised on behalf of the Company to:

{{matters|list}}

including signing applications, returns, forms, affidavits and correspondence, appearing before the relevant authorities, and using a digital signature certificate for these purposes.

**RESOLVED FURTHER THAT** this authority shall remain in force until revoked by the Board, and a copy of this resolution certified by a director be provided to any authority as evidence of it."

Certified true copy

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{meetingDate|date}}
