---json
{"title":"Engagement letter for a CA, CS or lawyer","summary":"Appoint a professional firm for accounting, tax, secretarial or legal work with a clear fee and scope.","docCategory":"legal","tags":["engagement letter","chartered accountant","company secretary","retainer","professional"],"signing":"both","fields":[{"key":"cpName","label":"Other party's name","required":true,"placeholder":"Acme Technologies Private Limited"},{"key":"cpType","label":"They are a","type":"select","options":["Company","Individual","LLP","Partnership firm","Sole proprietorship"],"default":"Partnership firm"},{"key":"cpAddress","label":"Their address","type":"textarea","required":true,"placeholder":"Registered office or residential address"},{"key":"cpId","label":"Their CIN / LLPIN / PAN","placeholder":"Optional","advanced":true},{"key":"cpSignatory","label":"Who signs for them","placeholder":"Name and designation","showIf":"cpType!=Individual"},{"key":"effectiveDate","label":"Effective date","type":"date","default":"today","required":true},{"key":"disputeCity","label":"Courts and arbitration seat (city)","default":"=company.city","advanced":true},{"key":"scope","label":"Work covered","type":"textarea","required":true,"default":"Monthly bookkeeping and GST returns\nTDS returns\nROC annual filings (AOC-4, MGT-7A)\nIncome tax return and tax audit (if applicable)"},{"key":"fee","label":"Fee","type":"money","required":true},{"key":"feeBasis","label":"Fee is","type":"select","options":["per month","per year","per assignment"]}],"filingNote":"Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property.","id":"professional-engagement","shelf":"advisors"}
---
Date: {{effectiveDate|date}}

To,
{{cpName}}
{{cpAddress}}

**Subject: Engagement for professional services**

Dear Sir / Madam,

{{company.name}} (CIN {{company.cin}}) is pleased to engage you for the following services:
{{scope|list}}

**Fees.** {{fee|money}} {{feeBasis}}, plus GST, payable within 15 days of your invoice after deduction of tax at source. Government fees and out-of-pocket expenses are reimbursed at actuals against receipts.

**Our responsibilities.** We will provide complete and accurate information and documents on time and are responsible for the accuracy of our records.

**Your responsibilities.** You will perform the services with due professional care in line with the standards of your professional body, meet statutory due dates where we provide information on time, alert us to compliance deadlines and risks, and keep our information confidential.

**Records and access.** Any credentials we share (MCA, GST, income tax portals) will be used only for this engagement, will not be shared further, and must be returned or deleted at the end of the engagement.

**Term.** This engagement continues until ended by either side on 30 days' written notice. On termination you will hand over all our records and provide a no-objection certificate where required.

Please sign and return a copy to confirm.

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Accepted for {{cpName}}

______________________________
{{cpSignatory|or:Partner}}
