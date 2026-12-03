---json
{"title":"Commission-based sales agent (independent)","summary":"An independent person or firm sells for you and earns only commission. Not an employee.","docCategory":"legal","law":"Indian Contract Act, 1872 (agency, ss.182-238) · CGST Act, 2017","tags":["commission","sales agent","independent","freelance sales","agency"],"popular":true,"signing":"both","fields":[{"key":"cpName","label":"Other party's name","required":true,"placeholder":"Acme Technologies Private Limited"},{"key":"cpType","label":"They are a","type":"select","options":["Company","Individual","LLP","Partnership firm","Sole proprietorship"],"default":"Individual"},{"key":"cpAddress","label":"Their address","type":"textarea","required":true,"placeholder":"Registered office or residential address"},{"key":"cpId","label":"Their CIN / LLPIN / PAN","placeholder":"Optional","advanced":true},{"key":"cpSignatory","label":"Who signs for them","placeholder":"Name and designation","showIf":"cpType!=Individual"},{"key":"effectiveDate","label":"Effective date","type":"date","default":"today","required":true},{"key":"disputeCity","label":"Courts and arbitration seat (city)","default":"=company.city","advanced":true},{"key":"products","label":"What they will sell","type":"textarea","required":true},{"key":"territory","label":"Territory / customer segment","default":"India"},{"key":"commissionPct","label":"Commission (% of net revenue collected)","type":"percent","required":true,"default":"10"},{"key":"recurring","label":"Commission on renewals","type":"select","options":["First year only","For as long as the customer pays","None (first invoice only)"]},{"key":"exclusive","label":"Exclusive in the territory","type":"toggle","default":"no"},{"key":"monthlyRetainer","label":"Fixed monthly retainer (optional)","type":"money","advanced":true},{"key":"tailMonths","label":"Commission after exit on deals they brought (months)","type":"number","default":"3","advanced":true},{"key":"noticeDays","label":"Notice to end (days)","type":"number","default":"30","advanced":true}],"filingNote":"Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property.","id":"commission-agent","shelf":"partners"}
---
COMMISSION SALES AGENT AGREEMENT

This Agreement is made on {{effectiveDate|date}} BETWEEN

**{{company.name}}**, a {{#if company.entityType == "LLP"}}limited liability partnership registered under the Limited Liability Partnership Act, 2008 with LLPIN {{company.cin}}{{else}}company incorporated under the Companies Act, 2013 with CIN {{company.cin}}{{/if}}, having its registered office at {{company.address}} (the "**Company**", which expression shall include its successors and permitted assigns);

AND

**{{cpName}}**, {{#if cpType == "Individual"}}an individual residing at {{cpAddress}}{{#if cpId}} (PAN: {{cpId}}){{/if}}{{else}}{{#if cpType == "Company"}}a company incorporated under the laws of India{{/if}}{{#if cpType == "LLP"}}a limited liability partnership registered in India{{/if}}{{#if cpType == "Partnership firm"}}a partnership firm{{/if}}{{#if cpType == "Sole proprietorship"}}a sole proprietorship{{/if}}{{#if cpId}} ({{cpId}}){{/if}} having its principal place of business at {{cpAddress}}{{/if}} (the "**Agent**").

**1. APPOINTMENT**
The Company appoints the Agent, on a {{#if exclusive}}exclusive{{else}}non-exclusive{{/if}} basis, to promote and solicit orders for the following products and services (the "**Products**") in {{territory|or:India}} (the "**Territory**"):
{{products|list}}
The Agent accepts the appointment on these terms.

**2. INDEPENDENT CONTRACTOR**
The Agent is an independent contractor, not an employee, partner or general agent of the Company. The Agent controls its own hours, methods and expenses, and is not entitled to salary, provident fund, gratuity, bonus, leave or any other employee benefit. The Agent is responsible for its own taxes, GST registration (where required) and statutory compliance.

**3. AUTHORITY**
The Agent may solicit orders but has no authority to accept orders, quote prices other than the Company's published prices, give discounts, make representations or bind the Company in any way. All orders are subject to the Company's written acceptance.

**4. COMMISSION**
4.1 The Agent earns commission of {{commissionPct}}% of Net Revenue actually collected by the Company from Qualified Customers.
4.2 "**Net Revenue**" means amounts received, excluding GST and other taxes, refunds, credits, chargebacks and third-party pass-through costs.
4.3 A "**Qualified Customer**" is a customer in the Territory first introduced by the Agent, registered by the Agent in the Company's CRM (or by email) before contract, and not already in active discussion with the Company in the preceding 6 months.
4.4 Renewals: {{#if recurring == "First year only"}}commission is paid on Net Revenue received in the first 12 months of each Qualified Customer's contract.{{/if}}{{#if recurring == "For as long as the customer pays"}}commission is paid on Net Revenue received from each Qualified Customer for as long as this Agreement is in force.{{/if}}{{#if recurring == "None (first invoice only)"}}commission is paid only on the first invoice paid by each Qualified Customer.{{/if}}
4.5 Commission is calculated monthly and paid by the 15th of the following month against the Agent's invoice (with GST if the Agent is registered), after deduction of tax at source as applicable.
4.6 If revenue is refunded or credited, the related commission is deducted from future payments.
{{#if monthlyRetainer}}4.7 In addition, the Company shall pay a fixed retainer of {{monthlyRetainer|money}} per month, which is not adjusted against commission.
{{/if}}
**5. AGENT'S DUTIES**
The Agent shall: (a) act in good faith and represent the Products accurately using only Company-approved materials; (b) comply with all laws, including anti-bribery laws and the Consumer Protection Act, 2019; (c) not make any payment or offer anything of value to obtain business improperly; (d) not represent competing products in the Territory without written consent; and (e) report pipeline activity monthly.

**6. CONFIDENTIALITY AND DATA**
The Agent shall keep confidential all non-public information of the Company, including prices, customers and leads, and comply with the Digital Personal Data Protection Act, 2023 when handling personal data. Customer lists and leads belong to the Company.

**7. TERM AND TERMINATION**
This Agreement starts on the Effective Date and continues until terminated. Either party may terminate on {{noticeDays|or:30}} days' written notice, or immediately for material breach, fraud or misconduct. After termination, the Agent will receive commission on Net Revenue collected within {{tailMonths|or:3}} months from Qualified Customers whose contracts were signed before termination. No other compensation is payable on termination.

**8. INDEMNITY**
The Agent shall indemnify the Company against losses arising from the Agent's breach, misrepresentation or violation of law.

**9. GENERAL**
(a) **Governing law and disputes.** This Agreement is governed by the laws of India. The parties will first try to settle any dispute by good-faith discussion for 30 days. Failing that, the dispute shall be referred to arbitration by a sole arbitrator appointed by mutual consent under the Arbitration and Conciliation Act, 1996. The seat and venue of arbitration shall be {{disputeCity|or:the city of the Company's registered office}}, and the language shall be English. Subject to this, the courts at {{disputeCity|or:the city of the Company's registered office}} shall have exclusive jurisdiction.

(b) **Notices.** Notices must be in writing and delivered by hand, registered post, courier or email to the addresses set out above (or as updated by notice). Email notices are effective when sent, unless a bounce-back is received.

(c) **Entire agreement and amendment.** This Agreement is the entire agreement between the parties on its subject and supersedes all earlier discussions. It may be amended only in writing signed by both parties.

(d) **Assignment.** Neither party may assign this Agreement without the other's prior written consent, except that the Company may assign it to an affiliate or to a successor of its business.

(e) **Severability and waiver.** If any provision is held invalid, the rest remains in force. A failure or delay to enforce a right is not a waiver of it.

(f) **Independent parties.** Nothing in this Agreement creates a partnership, joint venture, agency or employment relationship unless expressly stated.

(g) **Counterparts and electronic signature.** This Agreement may be signed in counterparts and by electronic signature in accordance with the Information Technology Act, 2000, each of which is an original.

(h) **Stamp duty.** The party named in the applicable State stamp law (or, failing that, the Company) shall bear the stamp duty on this Agreement.

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

{{#if cpType == "Individual"}}**{{cpName}}**

______________________________
Signature{{else}}For and on behalf of **{{cpName}}**

______________________________
Name and designation: {{cpSignatory|or:Authorised signatory}}{{/if}}
