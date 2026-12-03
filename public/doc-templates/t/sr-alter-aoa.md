---json
{"title":"Adoption of new Articles of Association (special resolution)","summary":"Members adopt new or amended Articles, for example after a funding round.","docCategory":"cs","law":"Companies Act, 2013 · s.14 · Form MGT-14 within 30 days","tags":["articles","aoa","special resolution","mgt-14","sha"],"signing":"shareholders","fields":[{"key":"meetingType","label":"Meeting","type":"select","options":["Extra-ordinary General Meeting","Annual General Meeting"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM"},{"key":"meetingPlace","label":"Venue","default":"=company.address"},{"key":"reason","label":"Why","default":"to incorporate the rights agreed in the shareholders' agreement entered into with the investors"},{"key":"mode","label":"Change","type":"select","options":["Adopt a new set of Articles","Amend specific articles"]},{"key":"changes","label":"Articles being amended","type":"textarea","showIf":"mode=Amend specific articles"}],"id":"sr-alter-aoa","shelf":"shareholders"}
---
CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE MEMBERS OF {{company.name|upper}} AT THE {{meetingType|upper}} HELD ON {{meetingDate|date}} AT {{meetingTime}} AT {{meetingPlace}}

CIN: {{company.cin}}
Registered office: {{company.address}}

**ITEM: ALTERATION OF ARTICLES OF ASSOCIATION — SPECIAL RESOLUTION**

"**RESOLVED THAT** pursuant to Section 14 and other applicable provisions of the Companies Act, 2013 and the rules made thereunder, {{#if mode == "Adopt a new set of Articles"}}the new set of Articles of Association, as placed before the meeting, be and is hereby approved and adopted as the Articles of Association of the Company in substitution for and to the exclusion of the existing Articles{{else}}the Articles of Association of the Company be and are hereby altered as follows:
{{changes|list}}{{/if}}, {{reason}}.

**RESOLVED FURTHER THAT** any director of the Company be and is hereby authorised to file Form MGT-14 with the Registrar of Companies within 30 days and do all acts necessary to give effect to this resolution."

Certified true copy

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{meetingDate|date}}
