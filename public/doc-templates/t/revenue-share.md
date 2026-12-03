---json
{"title":"Revenue share agreement","summary":"Two parties split the revenue from a product, channel or project, with reporting and audit rights.","docCategory":"legal","law":"Indian Contract Act, 1872 · CGST Act, 2017","tags":["revenue share","rev share","profit share","collaboration","white label"],"popular":true,"signing":"both","fields":[{"key":"cpName","label":"Other party's name","required":true,"placeholder":"Acme Technologies Private Limited"},{"key":"cpType","label":"They are a","type":"select","options":["Company","Individual","LLP","Partnership firm","Sole proprietorship"]},{"key":"cpAddress","label":"Their address","type":"textarea","required":true,"placeholder":"Registered office or residential address"},{"key":"cpId","label":"Their CIN / LLPIN / PAN","placeholder":"Optional","advanced":true},{"key":"cpSignatory","label":"Who signs for them","placeholder":"Name and designation","showIf":"cpType!=Individual"},{"key":"effectiveDate","label":"Effective date","type":"date","default":"today","required":true},{"key":"disputeCity","label":"Courts and arbitration seat (city)","default":"=company.city","advanced":true},{"key":"arrangement","label":"What revenue is being shared","type":"textarea","required":true,"placeholder":"Revenue from subscriptions to the Product sold to customers introduced through the Partner's platform"},{"key":"collector","label":"Who collects the money from customers","type":"select","options":["Company","Partner"]},{"key":"companyPct","label":"Company's share (%)","type":"percent","required":true,"default":"70"},{"key":"partnerPct","label":"Partner's share (%)","type":"percent","required":true,"default":"30"},{"key":"deductions","label":"Deducted before splitting","type":"textarea","default":"GST and other taxes\nPayment gateway charges\nRefunds and chargebacks"},{"key":"settlement","label":"Settled","type":"select","options":["monthly","quarterly"]},{"key":"minimumGuarantee","label":"Minimum guarantee per period (optional)","type":"money","advanced":true},{"key":"termMonths","label":"Term (months)","type":"number","default":"24"}],"filingNote":"Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property.","id":"revenue-share","shelf":"partners"}
---
REVENUE SHARE AGREEMENT

This Revenue Share Agreement is made on {{effectiveDate|date}} BETWEEN

**{{company.name}}**, a {{#if company.entityType == "LLP"}}limited liability partnership registered under the Limited Liability Partnership Act, 2008 with LLPIN {{company.cin}}{{else}}company incorporated under the Companies Act, 2013 with CIN {{company.cin}}{{/if}}, having its registered office at {{company.address}} (the "**Company**", which expression shall include its successors and permitted assigns);

AND

**{{cpName}}**, {{#if cpType == "Individual"}}an individual residing at {{cpAddress}}{{#if cpId}} (PAN: {{cpId}}){{/if}}{{else}}{{#if cpType == "Company"}}a company incorporated under the laws of India{{/if}}{{#if cpType == "LLP"}}a limited liability partnership registered in India{{/if}}{{#if cpType == "Partnership firm"}}a partnership firm{{/if}}{{#if cpType == "Sole proprietorship"}}a sole proprietorship{{/if}}{{#if cpId}} ({{cpId}}){{/if}} having its principal place of business at {{cpAddress}}{{/if}} (the "**Partner**").

**1. ARRANGEMENT**
The parties shall share revenue arising from: {{arrangement}} (the "**Shared Revenue**").

**2. SPLIT**
2.1 Net Revenue shall be shared {{companyPct}}% to the Company and {{partnerPct}}% to the Partner.
2.2 "**Net Revenue**" means gross amounts actually received for the Shared Revenue less:
{{deductions|bullets}}
2.3 {{#if minimumGuarantee}}The {{collector}} guarantees the other party a minimum of {{minimumGuarantee|money}} per {{settlement}} period. Any shortfall shall be paid with the settlement.{{else}}There is no minimum guarantee.{{/if}}

**3. COLLECTION AND SETTLEMENT**
3.1 The {{collector}} shall collect all amounts from customers and hold the other party's share in trust until paid.
3.2 Within 10 days after each {{settlement|or:monthly}} period, the {{collector}} shall send a statement showing gross receipts, deductions, Net Revenue and each party's share, and pay the other party's share within 15 days of the statement, against a GST-compliant invoice from the receiving party.
3.3 Tax at source shall be deducted as applicable and certificates issued on time.

**4. RECORDS AND AUDIT**
Each party shall keep complete and accurate records relating to Shared Revenue for 8 years. Once a year, on 15 days' notice, the other party (or its chartered accountant) may inspect these records. If the audit shows an underpayment of more than 5%, the audited party shall pay the shortfall with interest at 12% per year and the reasonable cost of the audit.

**5. RESPONSIBILITIES**
Each party shall perform its role diligently, comply with applicable laws including consumer protection and data protection laws, and not make representations on behalf of the other.

**6. INTELLECTUAL PROPERTY**
Each party keeps its own intellectual property. Each grants the other a limited, non-exclusive licence to use its name and logo solely to perform this Agreement, following the owner's brand guidelines.

**7. CONFIDENTIALITY**
The terms of this Agreement and all revenue data are confidential.

**8. TERM AND TERMINATION**
This Agreement runs for {{termMonths|or:24}} months and renews for 12-month periods unless either party gives 60 days' notice. Either party may terminate immediately for material breach not cured within 30 days of notice, or if the other becomes insolvent. Revenue received after termination for sales made before termination continues to be shared.

**9. LIABILITY**
Neither party is liable for indirect or consequential loss. Each party's total liability is capped at the amounts paid or payable to it under this Agreement in the preceding 12 months, except for fraud, breach of confidentiality, or failure to pay amounts due.

**10. GENERAL**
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
