---json
{"title":"Approval of ESOP plan (for members' approval)","summary":"Board approves an ESOP plan and pool, and recommends the special resolution to shareholders.","docCategory":"cs","law":"Companies Act, 2013 · s.62(1)(b) · Rule 12, Companies (Share Capital and Debentures) Rules, 2014","tags":["esop","plan","pool","stock options"],"signing":"board","fields":[{"key":"passedBy","label":"How was it passed?","type":"select","options":["Board meeting","Circular resolution (Section 175)"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM","showIf":"passedBy=Board meeting"},{"key":"meetingPlace","label":"Venue","default":"=company.address","showIf":"passedBy=Board meeting","help":"Write 'through video conferencing' if held online."},{"key":"planName","label":"Plan name","default":"ESOP Plan 2026"},{"key":"pool","label":"Options in the pool","type":"number","required":true},{"key":"poolPct","label":"That is (% of fully diluted capital)","type":"percent","default":"10"},{"key":"committee","label":"Administered by","type":"select","options":["the Board","the Nomination and Remuneration Committee"]}],"id":"br-esop-plan","shelf":"board"}
---
{{#if passedBy == "Board meeting"}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} AT ITS MEETING HELD ON {{meetingDate|date}} AT {{meetingTime}} AT {{meetingPlace}}{{else}}CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF {{company.name|upper}} BY CIRCULATION UNDER SECTION 175 OF THE COMPANIES ACT, 2013, DEEMED PASSED ON {{meetingDate|date}}{{/if}}

CIN: {{company.cin}}
Registered office: {{company.address}}

**APPROVAL OF {{planName|upper}}**

"**RESOLVED THAT** subject to the approval of the members by special resolution under Section 62(1)(b) of the Companies Act, 2013 read with Rule 12 of the Companies (Share Capital and Debentures) Rules, 2014, the {{planName}} (the "Plan"), as placed before the Board, be and is hereby approved, under which up to {{pool|num}} options (about {{poolPct}}% of the fully diluted share capital) may be granted to eligible employees and directors of the Company, each option convertible into one equity share.

**RESOLVED FURTHER THAT** the Plan shall be administered by {{committee}}, which shall decide grants, vesting (not less than one year from grant), exercise price and other terms within the Plan, and the Company shall disclose the details required by Rule 12 in the explanatory statement to the notice and in the Board's report.

**RESOLVED FURTHER THAT** the Plan be placed before the members for approval by special resolution, and any director be authorised to do all acts necessary to give effect to this resolution."

Certified true copy

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{meetingDate|date}}
