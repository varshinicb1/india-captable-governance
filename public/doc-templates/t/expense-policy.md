---json
{"title":"Travel and expense reimbursement policy","summary":"What staff can claim, limits, approval and GST invoice rules.","docCategory":"hr","tags":["expense","reimbursement","travel","policy"],"signing":"company","fields":[{"key":"hotelLimit","label":"Hotel limit per night","type":"money","default":"6000"},{"key":"perDiem","label":"Daily allowance on travel","type":"money","default":"1000"},{"key":"flightClass","label":"Flights","default":"economy, booked at least 7 days in advance where possible"},{"key":"submitDays","label":"Claim within (days)","type":"number","default":"30"},{"key":"approver","label":"Approver","default":"the employee's manager"},{"key":"effective","label":"Effective from","type":"date","default":"today"}],"id":"expense-policy","shelf":"policies"}
---
**TRAVEL AND EXPENSE POLICY**

Effective from {{effective|date}}. Applies to all employees and consultants of {{company.name}} who incur expenses for Company business.

**1. Principle.** Spend Company money as if it were your own. Only reasonable, necessary business expenses are reimbursed.

**2. Approval.** Travel and any single expense above ₹5,000 needs prior approval from {{approver}}.

**3. Travel.** Flights: {{flightClass}}. Trains: AC 2-tier or AC chair car. Local travel: app cabs or public transport. Hotels: up to {{hotelLimit|money}} per night. Daily allowance: {{perDiem|money}} for meals and incidentals on outstation travel days.

**4. GST invoices.** Ask for a GST invoice in the Company's name and GSTIN ({{company.gstin}}) for hotels, flights and other eligible expenses so the Company can claim input tax credit.

**5. Claims.** Submit claims with original receipts within {{submitDays}} days of the expense. Claims are reimbursed with the next payroll. Late or unsupported claims may be rejected.

**6. Not reimbursed.** Personal entertainment, alcohol (unless approved for client entertainment), fines and penalties, upgrades, and expenses for family members.

**7. Misuse.** False or inflated claims are serious misconduct.

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]
