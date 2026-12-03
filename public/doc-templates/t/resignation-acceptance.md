---json
{"title":"Resignation acceptance letter","summary":"Accept a resignation and confirm the last working day and handover.","docCategory":"hr","tags":["resignation","exit","notice"],"signing":"company","fields":[{"key":"personName","label":"Employee's full name","required":true,"placeholder":"Ananya Rao"},{"key":"personAddress","label":"Employee's address","type":"textarea","advanced":true},{"key":"designation","label":"Designation","required":true,"placeholder":"Product Manager"},{"key":"department","label":"Team","placeholder":"Product","advanced":true},{"key":"resignationDate","label":"Resignation received on","type":"date","required":true},{"key":"lastDay","label":"Last working day","type":"date","required":true},{"key":"handoverTo","label":"Hand over to","type":"person"}],"id":"resignation-acceptance","shelf":"people"}
---
Date: {{today|date}}

{{personName}}
{{designation}}

**Subject: Acceptance of resignation**

Dear {{personName}},

We acknowledge receipt of your resignation dated {{resignationDate|date}}. Your resignation is accepted, and your last working day with the Company will be {{lastDay|date}}.

Before your last working day, please:
• complete the handover of your work{{#if handoverTo}} to {{handoverTo}}{{/if}};
• return all Company property, including laptop, ID card, access cards and documents;
• delete any Company data from personal devices; and
• complete the exit formalities with the People team.

Your final wages will be paid within two working days of your last working day, as the Code on Wages, 2019 requires, and other dues (such as gratuity, if eligible) within the time the law allows. Your relieving and experience letter will be issued on completion of handover and will not be withheld to recover any amount. Your confidentiality and intellectual property obligations continue after you leave.

We thank you for your contributions and wish you success.

Yours sincerely,

[[sign:{{signatory.name}}|{{signatory.title}}]]
