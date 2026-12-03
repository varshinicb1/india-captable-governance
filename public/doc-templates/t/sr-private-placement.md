---json
{"title":"Private placement of shares (special resolution)","summary":"Members approve an offer of shares to identified investors under s.42, before the PAS-4 offer letter goes out.","docCategory":"cs","law":"Companies Act, 2013 · ss.42, 62(1)(c) · Rule 14 · Form MGT-14","tags":["private placement","pas-4","fundraise","special resolution","preferential allotment"],"signing":"shareholders","fields":[{"key":"meetingType","label":"Meeting","type":"select","options":["Extra-ordinary General Meeting","Annual General Meeting"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM"},{"key":"meetingPlace","label":"Venue","default":"=company.address"},{"key":"investors","label":"Proposed allottees (name, number, amount)","type":"textarea","required":true},{"key":"shareType","label":"Security","type":"select","options":["equity shares","Compulsorily Convertible Preference Shares (CCPS)","Compulsorily Convertible Debentures (CCD)"]},{"key":"count","label":"Total number","type":"number","required":true},{"key":"price","label":"Issue price per security","type":"money","required":true},{"key":"valuer","label":"Valuation report by","placeholder":"Registered valuer name and report date"}],"id":"sr-private-placement","shelf":"shareholders"}
---
CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE MEMBERS OF {{company.name|upper}} AT THE {{meetingType|upper}} HELD ON {{meetingDate|date}} AT {{meetingTime}} AT {{meetingPlace}}

CIN: {{company.cin}}
Registered office: {{company.address}}

**ITEM: ISSUE OF {{shareType|upper}} ON A PRIVATE PLACEMENT BASIS — SPECIAL RESOLUTION**

"**RESOLVED THAT** pursuant to Sections 23, 42 and 62(1)(c) of the Companies Act, 2013 read with Rule 14 of the Companies (Prospectus and Allotment of Securities) Rules, 2014 and Rule 13 of the Companies (Share Capital and Debentures) Rules, 2014, and other applicable laws, the consent of the members be and is hereby accorded to offer and issue up to {{count|num}} {{shareType}} at a price of {{price|money}} per security{{#if valuer}} (being not less than the fair value determined by {{valuer}}){{/if}}, aggregating up to the amount stated below, on a private placement basis to the following identified persons:

{{investors|list}}

**RESOLVED FURTHER THAT** the offer shall be made through a private placement offer cum application letter in Form PAS-4, the subscription money shall be received only by banking channels into a separate bank account, and the allotment shall be completed within 60 days of receipt of money.

**RESOLVED FURTHER THAT** the Board be authorised to finalise the terms, issue the offer letter, allot the securities, file Forms MGT-14 and PAS-3, and do all acts necessary to give effect to this resolution."

**Explanatory statement under Section 102:** The Company proposes to raise funds by issuing securities to the persons named above. The particulars required by Rule 13(2) of the Companies (Share Capital and Debentures) Rules, 2014, including the object of the issue, the basis of price, the identity of allottees and the change in control (if any), are annexed. None of the directors or key managerial personnel or their relatives is interested in this resolution except as shareholders.

Certified true copy

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{meetingDate|date}}
