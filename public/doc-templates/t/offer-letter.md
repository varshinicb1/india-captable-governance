---json
{"title":"Offer letter","summary":"A short, friendly offer with CTC, joining date and optional ESOPs. Send this first; the appointment letter follows on joining.","docCategory":"hr","law":"Labour codes and State Shops & Establishments Act","tags":["offer","hiring","job offer","ctc"],"popular":true,"signing":"company","fields":[{"key":"personName","label":"Employee's full name","required":true,"placeholder":"Ananya Rao"},{"key":"personAddress","label":"Employee's address","type":"textarea","advanced":true},{"key":"designation","label":"Designation","required":true,"placeholder":"Product Manager"},{"key":"department","label":"Team","placeholder":"Product","advanced":true},{"key":"ctc","label":"Annual CTC","type":"money","required":true,"default":"1200000"},{"key":"variablePct","label":"Of which variable pay (%)","type":"percent","default":"0","advanced":true},{"key":"joiningDate","label":"Joining date","type":"date","required":true},{"key":"location","label":"Work location","default":"=company.city"},{"key":"workMode","label":"Work mode","type":"select","options":["Office","Hybrid","Remote"]},{"key":"reportsTo","label":"Reports to","type":"person"},{"key":"esop","label":"Stock options offered (number)","type":"number","default":"0"},{"key":"acceptBy","label":"Accept by","type":"date"},{"key":"probationMonths","label":"Probation (months)","type":"number","default":"3","advanced":true}],"id":"offer-letter","shelf":"people"}
---
Date: {{today|date}}

{{personName}}
{{personAddress}}

**Subject: Offer of employment as {{designation}}**

Dear {{personName}},

We are delighted to offer you the position of **{{designation}}**{{#if department}} in our {{department}} team{{/if}} at {{company.name}}. We were impressed by you and we think you'll do great work here.

**Key terms**

• Annual cost to company (CTC): {{ctc|money}} ({{ctc|words}}){{#if variablePct}}, of which {{variablePct}}% is variable pay linked to performance{{/if}}. A detailed salary structure is attached as Annexure A.
• Joining date: {{joiningDate|date}}
• Location: {{location}} ({{workMode|lower}})
{{#if reportsTo}}• Reporting to: {{reportsTo}}{{#if reportsTo_title}}, {{reportsTo_title}}{{/if}}
{{/if}}{{#if esop}}• Stock options: subject to Board approval, you will be granted {{esop|num}} options under the company's Employee Stock Option Plan, vesting over four years with a one-year cliff, on the terms of the plan and your grant letter.
{{/if}}• Probation: {{probationMonths|or:3}} months.

This offer depends on satisfactory reference and background checks, the documents you provide being genuine, and you not being bound by any agreement that stops you from joining us. You will be asked to sign our Confidentiality and Invention Assignment Agreement on joining.

Your detailed appointment letter, covering leave, benefits, notice period and policies, will be issued on joining.

Please sign and return a copy of this letter{{#if acceptBy}} by {{acceptBy|date}}{{/if}} to confirm your acceptance. This offer lapses if not accepted by then.

We are excited to have you on board.

Yours sincerely,

[[sign:{{signatory.name}}|{{signatory.title}}]]

**Acceptance**
I accept the offer on the terms above and will join on {{joiningDate|date}}.

______________________________
{{personName}}
Date:
