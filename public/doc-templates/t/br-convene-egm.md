---json
{"title":"Convening an extra-ordinary general meeting","summary":"Call an EGM and approve its notice and explanatory statement.","docCategory":"cs","law":"Companies Act, 2013 · ss.100, 101, 102","tags":["egm","general meeting","notice","shareholders meeting"],"signing":"board","fields":[{"key":"passedBy","label":"How was it passed?","type":"select","options":["Board meeting","Circular resolution (Section 175)"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM","showIf":"passedBy=Board meeting"},{"key":"meetingPlace","label":"Venue","default":"=company.address","showIf":"passedBy=Board meeting","help":"Write 'through video conferencing' if held online."},{"key":"egmDate","label":"EGM date","type":"date","required":true},{"key":"egmTime","label":"EGM time","default":"11:00 AM"},{"key":"egmPlace","label":"EGM venue","default":"=company.address"},{"key":"items","label":"Business to be transacted","type":"textarea","required":true,"placeholder":"Increase in authorised share capital\nAlteration of Memorandum of Association"},{"key":"shortNotice","label":"Hold on shorter notice (with member consent)","type":"toggle","default":"no"}],"id":"br-convene-egm","shelf":"board"}
---
{{#if passedBy == "Board meeting"}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} AT ITS MEETING HELD ON {{meetingDate|date}} AT {{meetingTime}} AT {{meetingPlace}}{{else}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} BY CIRCULATION UNDER SECTION 175 OF THE COMPANIES ACT, 2013, DEEMED PASSED ON {{meetingDate|date}}{{/if}}

CIN: {{company.cin}}
Registered office: {{company.address}}

**CONVENING OF AN EXTRA-ORDINARY GENERAL MEETING**

"**RESOLVED THAT** pursuant to Sections 100, 101 and 102 of the Companies Act, 2013, an Extra-ordinary General Meeting of the members of the Company be held on {{egmDate|date}} at {{egmTime}} at {{egmPlace}} to transact the following business:

{{items|list}}

**RESOLVED FURTHER THAT** the draft notice of the meeting along with the explanatory statement, as placed before the Board, be and is hereby approved, and any director be authorised to sign and send it to all members, directors and auditors{{#if shortNotice}}, and to obtain the consent of the members for holding the meeting at shorter notice under Section 101(1){{/if}}."

Certified true copy

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{meetingDate|date}}
