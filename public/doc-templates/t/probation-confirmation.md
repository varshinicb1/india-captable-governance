---json
{"title":"Probation confirmation letter","summary":"Confirm an employee after probation, with an optional salary change.","docCategory":"hr","tags":["confirmation","probation"],"signing":"company","fields":[{"key":"personName","label":"Employee's full name","required":true,"placeholder":"Ananya Rao"},{"key":"personAddress","label":"Employee's address","type":"textarea","advanced":true},{"key":"designation","label":"Designation","required":true,"placeholder":"Product Manager"},{"key":"department","label":"Team","placeholder":"Product","advanced":true},{"key":"confirmDate","label":"Confirmed from","type":"date","default":"today"},{"key":"newCtc","label":"Revised annual CTC (leave blank if unchanged)","type":"money"},{"key":"noticeDays","label":"Notice period from now (days)","type":"number","default":"60"}],"id":"probation-confirmation","shelf":"people"}
---
Date: {{today|date}}

{{personName}}
{{designation}}

**Subject: Confirmation of employment**

Dear {{personName}},

We are pleased to confirm your employment as {{designation}} with effect from {{confirmDate|date}}, on successful completion of your probation.

{{#if newCtc}}Your annual cost to company is revised to {{newCtc|money}} ({{newCtc|words}}) from the same date. A revised salary structure is attached.

{{/if}}From the date of confirmation, the notice period applicable to you is {{noticeDays|or:60}} days. All other terms of your appointment letter remain unchanged.

Thank you for your contribution. We look forward to your continued growth with us.

Yours sincerely,

[[sign:{{signatory.name}}|{{signatory.title}}]]
