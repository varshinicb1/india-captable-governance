---json
{"title":"Relieving and experience letter","summary":"Confirms an employee's tenure and that they have been relieved after handover.","docCategory":"hr","tags":["relieving","experience","exit","service certificate"],"popular":true,"signing":"company","fields":[{"key":"personName","label":"Employee's full name","required":true,"placeholder":"Ananya Rao"},{"key":"personAddress","label":"Employee's address","type":"textarea","advanced":true},{"key":"designation","label":"Designation","required":true,"placeholder":"Product Manager"},{"key":"department","label":"Team","placeholder":"Product","advanced":true},{"key":"employeeCode","label":"Employee code","advanced":true},{"key":"joiningDate","label":"Joined on","type":"date","required":true},{"key":"lastDay","label":"Last working day","type":"date","required":true,"default":"today"},{"key":"conduct","label":"Add a good-conduct line","type":"toggle","default":"yes"}],"id":"relieving-experience","shelf":"people"}
---
Date: {{today|date}}

**TO WHOMSOEVER IT MAY CONCERN**

This is to certify that **{{personName}}**{{#if employeeCode}} (Employee code {{employeeCode}}){{/if}} was employed with {{company.name}} from {{joiningDate|date}} to {{lastDay|date}}. At the time of leaving, {{personName}} held the position of **{{designation}}**{{#if department}} in the {{department}} team{{/if}}.

{{personName}} resigned from the services of the Company and has been relieved of all duties with effect from the close of business on {{lastDay|date}}, after completing the handover of responsibilities.
{{#if conduct}}
During this period we found {{personName}} sincere and hardworking, and their conduct was good. We wish them the very best in their future endeavours.
{{/if}}
Yours sincerely,

[[sign:{{signatory.name}}|{{signatory.title}}]]
