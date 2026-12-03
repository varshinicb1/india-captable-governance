---json
{"title":"Change of bank signatories","summary":"Add or remove people who can operate the company's bank account.","docCategory":"cs","law":"Companies Act, 2013 · s.179","tags":["bank","signatories","change","mandate"],"signing":"board","fields":[{"key":"passedBy","label":"How was it passed?","type":"select","options":["Board meeting","Circular resolution (Section 175)"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM","showIf":"passedBy=Board meeting"},{"key":"meetingPlace","label":"Venue","default":"=company.address","showIf":"passedBy=Board meeting","help":"Write 'through video conferencing' if held online."},{"key":"bank","label":"Bank, branch and account number","required":true},{"key":"remove","label":"Remove (one per line)","type":"textarea"},{"key":"add","label":"Add (name, designation)","type":"textarea"},{"key":"mode","label":"Operate","type":"select","options":["singly","jointly by any two"]}],"id":"br-change-signatories","shelf":"board"}
---
{{#if passedBy == "Board meeting"}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} AT ITS MEETING HELD ON {{meetingDate|date}} AT {{meetingTime}} AT {{meetingPlace}}{{else}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} BY CIRCULATION UNDER SECTION 175 OF THE COMPANIES ACT, 2013, DEEMED PASSED ON {{meetingDate|date}}{{/if}}

CIN: {{company.cin}}
Registered office: {{company.address}}

**CHANGE IN AUTHORISED SIGNATORIES OF THE BANK ACCOUNT WITH {{bank|upper}}**

"**RESOLVED THAT** in partial modification of earlier resolutions, the operating instructions for the Company's account with {{bank}} be changed as follows:
{{#if remove}}
The following persons shall cease to be authorised signatories with immediate effect:
{{remove|list}}
{{/if}}{{#if add}}
The following persons be added as authorised signatories:
{{add|list}}
{{/if}}
The account shall be operated {{mode}} by the authorised signatories.

**RESOLVED FURTHER THAT** a certified copy of this resolution be sent to the bank, and any director be authorised to sign the forms required to give effect to it."

Certified true copy

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{meetingDate|date}}
