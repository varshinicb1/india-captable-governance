---json
{"title":"Allotment of shares","summary":"Allot equity or preference shares after receiving subscription money, and issue share certificates.","docCategory":"cs","law":"Companies Act, 2013 · ss.23, 39, 42, 62 · Form PAS-3 within 15 days of a private placement (30 days otherwise)","tags":["allotment","shares","pas-3","fundraise","issue of shares"],"signing":"board","popular":true,"fields":[{"key":"passedBy","label":"How was it passed?","type":"select","options":["Board meeting","Circular resolution (Section 175)"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM","showIf":"passedBy=Board meeting"},{"key":"meetingPlace","label":"Venue","default":"=company.address","showIf":"passedBy=Board meeting","help":"Write 'through video conferencing' if held online."},{"key":"allottees","label":"Allottees: name, number of shares, amount","type":"textarea","required":true,"placeholder":"Acme Ventures Fund I, 25,000 CCPS, ₹2,50,00,000"},{"key":"shareType","label":"Shares","type":"select","options":["equity shares","Compulsorily Convertible Preference Shares (CCPS)"]},{"key":"count","label":"Total number of shares","type":"number","required":true},{"key":"faceValue","label":"Face value per share","type":"money","default":"10"},{"key":"premium","label":"Premium per share","type":"money","default":"0"},{"key":"route","label":"Issued by","type":"select","options":["private placement (s.42 and s.62(1)(c))","rights issue (s.62(1)(a))","ESOP exercise (s.62(1)(b))"]},{"key":"srDate","label":"Date of special resolution (if any)","type":"date"}],"id":"br-allotment","shelf":"board"}
---
{{#if passedBy == "Board meeting"}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} AT ITS MEETING HELD ON {{meetingDate|date}} AT {{meetingTime}} AT {{meetingPlace}}{{else}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} BY CIRCULATION UNDER SECTION 175 OF THE COMPANIES ACT, 2013, DEEMED PASSED ON {{meetingDate|date}}{{/if}}

CIN: {{company.cin}}
Registered office: {{company.address}}

**ALLOTMENT OF {{shareType|upper}}**

"**RESOLVED THAT** pursuant to Sections 23, 39, 42 and 62 and other applicable provisions of the Companies Act, 2013 and the rules made thereunder, the Articles of Association of the Company{{#if srDate}}, the special resolution passed by the members on {{srDate|date}}{{/if}}, and on receipt of the full subscription money in the Company's separate bank account, the Board hereby allots {{count|num}} {{shareType}} of face value {{faceValue|money}} each{{#if premium}} at a premium of {{premium|money}} per share{{/if}}, by way of {{route}}, to the following persons:

{{allottees|list}}

**RESOLVED FURTHER THAT** the shares so allotted shall rank pari passu with the existing {{shareType}} of the Company in all respects, and the names of the allottees be entered in the register of members.

**RESOLVED FURTHER THAT** share certificates (or credit to the allottees' demat accounts) be issued within the time required by law, and any director of the Company be and is hereby severally authorised to sign the share certificates jointly with another director or the Company Secretary, file Form PAS-3 (return of allotment) with the Registrar of Companies within the time required by law (15 days for a private placement under section 42), and do all things necessary to give effect to this resolution."

Certified true copy

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{meetingDate|date}}
