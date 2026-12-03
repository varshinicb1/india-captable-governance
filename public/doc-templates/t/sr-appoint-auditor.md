---json
{"title":"Appointment of statutory auditor at AGM (ordinary resolution)","summary":"Members appoint the auditor for five years from this AGM.","docCategory":"cs","law":"Companies Act, 2013 · s.139(1) · Form ADT-1 within 15 days","tags":["auditor","agm","adt-1","statutory auditor"],"signing":"shareholders","fields":[{"key":"meetingType","label":"Meeting","type":"select","options":["Extra-ordinary General Meeting","Annual General Meeting"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM"},{"key":"meetingPlace","label":"Venue","default":"=company.address"},{"key":"auditor","label":"Audit firm","required":true},{"key":"frn","label":"Firm registration number","required":true},{"key":"agmNumber","label":"Which AGM is this","default":"first","placeholder":"first / sixth"},{"key":"untilAgm","label":"Holds office until the conclusion of the","default":"sixth Annual General Meeting"}],"id":"sr-appoint-auditor","shelf":"shareholders"}
---
CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE MEMBERS OF {{company.name|upper}} AT THE {{meetingType|upper}} HELD ON {{meetingDate|date}} AT {{meetingTime}} AT {{meetingPlace}}

CIN: {{company.cin}}
Registered office: {{company.address}}

**ITEM: APPOINTMENT OF STATUTORY AUDITORS — ORDINARY RESOLUTION**

"**RESOLVED THAT** pursuant to Sections 139, 141 and 142 and other applicable provisions of the Companies Act, 2013 and the Companies (Audit and Auditors) Rules, 2014, and having received their consent and eligibility certificate, {{auditor}} (Firm Registration No. {{frn}}) be and are hereby appointed as the Statutory Auditors of the Company for a term of five consecutive years, to hold office from the conclusion of this {{agmNumber}} Annual General Meeting until the conclusion of the {{untilAgm}}, at such remuneration as may be fixed by the Board in consultation with the auditors.

**RESOLVED FURTHER THAT** any director be authorised to file Form ADT-1 with the Registrar of Companies within 15 days and do all acts necessary."

Certified true copy

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{meetingDate|date}}
