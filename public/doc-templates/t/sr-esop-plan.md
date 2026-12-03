---json
{"title":"Approval of ESOP plan (special resolution)","summary":"Members approve the ESOP plan and pool, with the disclosures required by Rule 12.","docCategory":"cs","law":"Companies Act, 2013 · s.62(1)(b) · Rule 12 · Form MGT-14","tags":["esop","special resolution","stock options","mgt-14"],"signing":"shareholders","fields":[{"key":"meetingType","label":"Meeting","type":"select","options":["Extra-ordinary General Meeting","Annual General Meeting"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM"},{"key":"meetingPlace","label":"Venue","default":"=company.address"},{"key":"planName","label":"Plan name","default":"ESOP Plan 2026"},{"key":"pool","label":"Options in the pool","type":"number","required":true},{"key":"eligible","label":"Who is eligible","default":"permanent employees and directors (other than independent directors and promoters holding more than 10% of shares, except where permitted for start-ups)"},{"key":"minVest","label":"Minimum vesting period","default":"one year from the grant date"},{"key":"exercisePriceBasis","label":"Exercise price","default":"as decided by the Board, being not less than the face value of the shares"},{"key":"maxVest","label":"Maximum vesting period","default":"five years from the grant date"},{"key":"appraisal","label":"How eligibility and grants are decided","default":"performance, role, length of service and contribution, as assessed by the Board or its compensation committee","advanced":true},{"key":"exercisePeriod","label":"Exercise period","default":"up to five years from vesting, or the shorter period in the Plan after leaving","advanced":true},{"key":"lockIn","label":"Lock-in on shares after exercise","default":"none, other than restrictions in the Articles and any shareholders' agreement","advanced":true},{"key":"maxPerEmployee","label":"Maximum options per employee","default":"as decided by the Board, within the pool, and less than 1% of the issued capital in any one year unless the members approve separately","advanced":true},{"key":"valuation","label":"Valuation method","default":"fair value by a registered valuer, for accounting under Ind AS 102 / the applicable accounting standard","advanced":true}],"id":"sr-esop-plan","shelf":"shareholders"}
---
CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE MEMBERS OF {{company.name|upper}} AT THE {{meetingType|upper}} HELD ON {{meetingDate|date}} AT {{meetingTime}} AT {{meetingPlace}}

CIN: {{company.cin}}
Registered office: {{company.address}}

**ITEM: APPROVAL OF THE {{planName|upper}} — SPECIAL RESOLUTION**

"**RESOLVED THAT** pursuant to Section 62(1)(b) of the Companies Act, 2013 read with Rule 12 of the Companies (Share Capital and Debentures) Rules, 2014, the Articles of Association and other applicable laws, the consent of the members be and is hereby accorded to the {{planName}} (the "Plan") and to the Board to create, grant, offer and issue up to {{pool|num}} options, each convertible into one equity share of the Company, to {{eligible}}, on the following key terms:

1. Total options: {{pool|num}}
2. Minimum vesting period: {{minVest}}
3. Exercise price: {{exercisePriceBasis}}
4. Exercise period and process, lock-in, and treatment on leaving: as set out in the Plan
5. Shares will be issued as fresh shares by the Company

**RESOLVED FURTHER THAT** the Board be authorised to administer, implement and modify the Plan (without prejudicing option holders), and to do all acts necessary, including filing Form MGT-14 within 30 days."

**Explanatory statement (Section 102 and Rule 12(2))**

The Board proposes the {{planName}} to attract and retain employees by giving them a stake in the Company. As Rule 12(2) requires, the members are informed that:
(a) total number of options to be granted: {{pool|num}};
(b) classes of employees eligible: {{eligible}};
(c) appraisal process for deciding eligibility: {{appraisal}};
(d) requirements of vesting and period of vesting: vesting may depend on continued service and performance, with a minimum vesting period of {{minVest}};
(e) maximum period within which options will vest: {{maxVest}};
(f) exercise price or the formula for arriving at it: {{exercisePriceBasis}};
(g) exercise period and process: {{exercisePeriod}}, by written notice and payment of the exercise price;
(h) lock-in period, if any: {{lockIn}};
(i) maximum number of options to be granted per employee and in aggregate: {{maxPerEmployee}}; in aggregate, the pool above;
(j) method the Company will use to value its options: {{valuation}};
(k) the Company will comply with the applicable accounting standards;
(l) the Board's report will disclose the details required by Rule 12(9) each year.
Grant of options to any employee equal to or exceeding 1% of the issued capital in a year needs a separate approval of the members.
None of the directors or key managerial personnel or their relatives is interested in this resolution except to the extent of options that may be granted to them under the Plan.

Certified true copy

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{meetingDate|date}}
