---json
{"title":"Sales commission plan (for employees)","summary":"Add commission or incentive pay to an employee's salary: rates, targets, when it is earned and paid, clawback.","docCategory":"hr","law":"Code on Wages 2019 s.2(y): commission is excluded from wages but counts in the 50% test · Income-tax Act 2025 (taxable as salary)","tags":["commission","incentive","sales","variable pay","spiff","quota"],"popular":true,"signing":"both","fields":[{"key":"personName","label":"Employee's full name","required":true,"placeholder":"Ananya Rao"},{"key":"personAddress","label":"Employee's address","type":"textarea","advanced":true},{"key":"designation","label":"Designation","required":true,"placeholder":"Product Manager"},{"key":"department","label":"Team","placeholder":"Product","advanced":true},{"key":"planPeriod","label":"Plan period","default":"=fy","help":"e.g. 2026-27 or Q1 2027"},{"key":"fixedPay","label":"Fixed annual pay (unchanged)","type":"money"},{"key":"target","label":"Sales target for the period","type":"money","required":true},{"key":"baseRate","label":"Commission on bookings up to target (%)","type":"percent","required":true,"default":"8"},{"key":"acceleratorRate","label":"Commission above target (%)","type":"percent","default":"12"},{"key":"earnedOn","label":"Commission is earned when","type":"select","options":["the customer pays","the contract is signed"]},{"key":"payout","label":"Paid","type":"select","options":["monthly","quarterly"]},{"key":"cap","label":"Maximum commission per period (optional)","type":"money","advanced":true},{"key":"clawbackDays","label":"Clawback if customer cancels within (days)","type":"number","default":"90","advanced":true}],"id":"commission-employee","shelf":"people"}
---
Date: {{today|date}}

{{personName}}
{{designation}}{{#if department}}, {{department}}{{/if}}

**Subject: Sales commission plan for {{planPeriod}}**

Dear {{personName}},

This letter sets out your commission plan for {{planPeriod}} (the "Plan Period"). It forms part of your terms of employment. {{#if fixedPay}}Your fixed annual pay remains {{fixedPay|money}}.{{/if}}

**1. Target.** Your sales target for the Plan Period is {{target|money}} ({{target|words}}) of Net Bookings.

**2. Rates.**
• {{baseRate}}% of Net Bookings up to 100% of target.
• {{acceleratorRate}}% of Net Bookings above target.
{{#if cap}}• Total commission for the Plan Period is capped at {{cap|money}}.
{{/if}}
**3. Net Bookings** means the first-year contract value of new business you close and that is booked in the Company's CRM in your name, excluding GST, taxes, refunds, discounts and credits. Where a deal is shared, the Company decides the split before payout.

**4. When commission is earned.** Commission is earned when {{earnedOn}}{{#if earnedOn == "the contract is signed"}}, but is paid only after the customer's first payment is received{{/if}}.

**5. Payment.** Earned commission is calculated and paid {{payout}} with salary for the following month, after deduction of tax and statutory contributions. Commission is part of your wages for the purposes of applicable labour laws.

**6. Clawback.** If a customer cancels, gets a refund or fails to pay within {{clawbackDays|or:90}} days of the commission being paid, the commission paid on that deal will be adjusted against future commission.

**7. Leaving the Company.** If your employment ends, commission already earned up to your last working day will be paid in your full and final settlement. Commission on deals that are earned after your last working day is not payable unless the Company decides otherwise in writing.

**8. Changes.** The Company may change territories, accounts or this plan for future periods with written notice. Changes will not reduce commission already earned.

**9. Integrity.** Deals must follow the Company's pricing and discount approvals and the Code of Conduct. Commission on deals obtained by misrepresentation or in breach of policy is not payable and may be recovered.

Please sign below to confirm you have read and accept this plan.

Yours sincerely,

[[sign:{{signatory.name}}|{{signatory.title}}]]

**Accepted**

______________________________
{{personName}}
Date:
