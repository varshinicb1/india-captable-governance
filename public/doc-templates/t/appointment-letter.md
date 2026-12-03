---json
{"title":"Appointment letter (full terms)","summary":"The complete employment contract issued on joining: salary, probation, leave, notice, confidentiality, IP, conduct.","docCategory":"hr","law":"Labour codes · State Shops & Establishments Act · POSH Act, 2013","tags":["appointment","employment contract","employment agreement"],"popular":true,"signing":"both","fields":[{"key":"personName","label":"Employee's full name","required":true,"placeholder":"Ananya Rao"},{"key":"personAddress","label":"Employee's address","type":"textarea","advanced":true},{"key":"designation","label":"Designation","required":true,"placeholder":"Product Manager"},{"key":"department","label":"Team","placeholder":"Product","advanced":true},{"key":"employeeCode","label":"Employee code","advanced":true},{"key":"ctc","label":"Annual CTC","type":"money","required":true,"default":"1200000"},{"key":"joiningDate","label":"Joined on","type":"date","required":true,"default":"today"},{"key":"location","label":"Work location","default":"=company.city"},{"key":"probationMonths","label":"Probation (months)","type":"number","default":"3"},{"key":"noticeProbation","label":"Notice during probation (days)","type":"number","default":"15","advanced":true},{"key":"noticeConfirmed","label":"Notice after confirmation (days)","type":"number","default":"60"},{"key":"leaveDays","label":"Paid leave per year (days)","type":"number","default":"18","advanced":true},{"key":"hours","label":"Working hours","default":"9 hours a day including a 1-hour break, Monday to Friday","advanced":true},{"key":"nonSolicitMonths","label":"No-poaching period after exit (months)","type":"number","default":"12","advanced":true}],"id":"appointment-letter","shelf":"people"}
---
Date: {{today|date}}

{{personName}}
{{#if employeeCode}}Employee code: {{employeeCode}}
{{/if}}{{personAddress}}

**Subject: Letter of appointment**

Dear {{personName}},

Further to our offer and your acceptance, we are pleased to appoint you as **{{designation}}**{{#if department}} in the {{department}} team{{/if}} of {{company.name}} (the "Company") with effect from {{joiningDate|date}}, on the following terms.

**1. Remuneration.** Your annual cost to company is {{ctc|money}} ({{ctc|words}}), structured as set out in Annexure A. Salary is paid monthly by bank transfer after statutory deductions, including provident fund, professional tax and income tax. Remuneration is confidential and is reviewed annually at the Company's discretion.

**2. Probation and confirmation.** You will be on probation for {{probationMonths|or:3}} months, which may be extended by up to 3 months. You will be confirmed in writing on successful completion.

**3. Place of work and hours.** You will be based at {{location}}, and may be asked to work from another location or travel for business. Working hours are {{hours|or:as per Company policy}}, subject to applicable law.

**4. Leave and holidays.** You are entitled to {{leaveDays|or:18}} days of paid leave per year (pro-rated in your first year), plus public holidays as notified by the Company and any leave required by law, including maternity benefit. Leave rules are in the Company's leave policy.

**5. Benefits.** You will be covered by provident fund, employees' state insurance (where applicable), gratuity and any group health insurance offered by the Company, as per law and policy.

**6. Duties.** You will perform the duties of your role and any other reasonable duties assigned to you, devote your full working time to the Company, and follow its policies, including the Code of Conduct, IT and data security policy and the Prevention of Sexual Harassment policy.

**7. Other work.** You shall not take up any other employment, business or paid assignment, or hold a directorship, without the Company's prior written consent.

**8. Confidentiality.** During and after employment you shall keep confidential all non-public information of the Company, its customers and partners, and use it only for your work. On leaving you must return all Company property and data.

**9. Intellectual property.** All inventions, works, code, designs and other intellectual property created by you in the course of employment, or using Company resources, belong to the Company from creation. You assign all such rights to the Company (including under Section 18 of the Copyright Act, 1957), waive moral rights to the extent permitted, and will sign any document needed to record this. You will sign the Company's Confidentiality and Invention Assignment Agreement, which forms part of this letter.

**10. Personal data.** The Company will process your personal data for employment purposes in line with the Digital Personal Data Protection Act, 2023 and its privacy notice for employees.

**11. Notice and termination.** During probation either party may end employment with {{noticeProbation|or:15}} days' notice. After confirmation, the notice period is {{noticeConfirmed|or:60}} days. The Company may pay salary in lieu of notice, and may adjust unserved notice against dues. The Company may terminate employment without notice for misconduct, after following a fair process as required by law.

**12. No poaching.** For {{nonSolicitMonths|or:12}} months after leaving, you shall not solicit any Company employee to leave, or solicit any customer you dealt with to move business away from the Company. Nothing in this letter stops you from working for any business after you leave.

**13. Full and final settlement.** On exit, dues will be settled within the time required by law after you complete the handover and return Company property.

**14. Governing law.** This letter is governed by the laws of India.

Please sign the duplicate copy of this letter as your acceptance.

Yours sincerely,

[[sign:{{signatory.name}}|{{signatory.title}}]]

**Acceptance**
I have read and understood these terms and accept them.

______________________________
{{personName}}
Date:
