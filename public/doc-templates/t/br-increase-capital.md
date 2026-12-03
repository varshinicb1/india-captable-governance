---json
{"title":"Recommending an increase in authorised capital","summary":"Board recommends increasing authorised share capital and calls the shareholder meeting.","docCategory":"cs","law":"Companies Act, 2013 · ss.13, 61, 64 · Form SH-7 within 30 days of members' approval","tags":["authorised capital","share capital","sh-7","increase"],"signing":"board","fields":[{"key":"passedBy","label":"How was it passed?","type":"select","options":["Board meeting","Circular resolution (Section 175)"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM","showIf":"passedBy=Board meeting"},{"key":"meetingPlace","label":"Venue","default":"=company.address","showIf":"passedBy=Board meeting","help":"Write 'through video conferencing' if held online."},{"key":"fromCapital","label":"Current authorised capital","type":"money","required":true},{"key":"toCapital","label":"New authorised capital","type":"money","required":true},{"key":"breakup","label":"New capital split","type":"textarea","default":"equity shares of ₹10 each"}],"id":"br-increase-capital","shelf":"board"}
---
{{#if passedBy == "Board meeting"}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} AT ITS MEETING HELD ON {{meetingDate|date}} AT {{meetingTime}} AT {{meetingPlace}}{{else}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} BY CIRCULATION UNDER SECTION 175 OF THE COMPANIES ACT, 2013, DEEMED PASSED ON {{meetingDate|date}}{{/if}}

CIN: {{company.cin}}
Registered office: {{company.address}}

**INCREASE IN AUTHORISED SHARE CAPITAL**

"**RESOLVED THAT** subject to the approval of the members by ordinary resolution under Section 61 of the Companies Act, 2013, the Board recommends that the authorised share capital of the Company be increased from {{fromCapital|money}} to {{toCapital|money}} ({{toCapital|words}}), divided into {{breakup}}, and that Clause V of the Memorandum of Association be altered accordingly.

**RESOLVED FURTHER THAT** this item be placed before the members at the next general meeting, and on approval any director be authorised to file Form SH-7 with the Registrar of Companies within 30 days and pay the applicable fees and stamp duty."

Certified true copy

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{meetingDate|date}}
