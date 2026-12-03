---json
{"title":"Salary revision / increment letter","summary":"Tell an employee about a raise, promotion or new CTC.","docCategory":"hr","tags":["increment","appraisal","raise","promotion","hike"],"popular":true,"signing":"company","fields":[{"key":"personName","label":"Employee's full name","required":true,"placeholder":"Ananya Rao"},{"key":"personAddress","label":"Employee's address","type":"textarea","advanced":true},{"key":"designation","label":"Designation","required":true,"placeholder":"Product Manager"},{"key":"department","label":"Team","placeholder":"Product","advanced":true},{"key":"oldCtc","label":"Current annual CTC","type":"money","required":true},{"key":"newCtc","label":"New annual CTC","type":"money","required":true},{"key":"newDesignation","label":"New designation (if promoted)"},{"key":"effectiveFrom","label":"Effective from","type":"date","default":"today"},{"key":"bonus","label":"One-time bonus (optional)","type":"money","advanced":true},{"key":"esop","label":"Additional stock options (optional)","type":"number","advanced":true}],"id":"salary-revision","shelf":"people"}
---
Date: {{today|date}}

{{personName}}
{{designation}}

**Subject: Revision of compensation{{#if newDesignation}} and promotion{{/if}}**

Dear {{personName}},

In recognition of your performance and contribution, we are pleased to inform you that your annual cost to company is revised from {{oldCtc|money}} to **{{newCtc|money}}** ({{newCtc|words}}) with effect from {{effectiveFrom|date}}.
{{#if newDesignation}}
You are also promoted to **{{newDesignation}}** from the same date.
{{/if}}{{#if bonus}}
In addition, you will receive a one-time performance bonus of {{bonus|money}}, payable with your next salary, subject to applicable taxes.
{{/if}}{{#if esop}}
Subject to Board approval, you will be granted {{esop|num}} additional stock options under the Company's ESOP plan, on the terms of a separate grant letter.
{{/if}}
A revised salary structure is attached. All other terms of employment remain unchanged. Compensation details are confidential.

Congratulations, and thank you for your work.

Yours sincerely,

[[sign:{{signatory.name}}|{{signatory.title}}]]
