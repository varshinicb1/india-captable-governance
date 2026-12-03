---json
{"title":"Vendor / supplier agreement","summary":"You buy goods or services from a vendor: scope, price, delivery, warranties, GST input credit.","docCategory":"legal","law":"Indian Contract Act, 1872 · Sale of Goods Act, 1930 · CGST Act, 2017","tags":["vendor","supplier","purchase","procurement"],"signing":"both","fields":[{"key":"cpName","label":"Other party's name","required":true,"placeholder":"Acme Technologies Private Limited"},{"key":"cpType","label":"They are a","type":"select","options":["Company","Individual","LLP","Partnership firm","Sole proprietorship"]},{"key":"cpAddress","label":"Their address","type":"textarea","required":true,"placeholder":"Registered office or residential address"},{"key":"cpId","label":"Their CIN / LLPIN / PAN","placeholder":"Optional","advanced":true},{"key":"cpSignatory","label":"Who signs for them","placeholder":"Name and designation","showIf":"cpType!=Individual"},{"key":"effectiveDate","label":"Effective date","type":"date","default":"today","required":true},{"key":"disputeCity","label":"Courts and arbitration seat (city)","default":"=company.city","advanced":true},{"key":"supply","label":"What they will supply","type":"textarea","required":true},{"key":"price","label":"Price","type":"money","required":true},{"key":"priceBasis","label":"Price is","type":"select","options":["per month","per order","fixed","per unit"]},{"key":"paymentDays","label":"You pay within (days of invoice)","type":"number","default":"30"},{"key":"warrantyMonths","label":"Warranty (months)","type":"number","default":"12"},{"key":"termMonths","label":"Term (months)","type":"number","default":"12"}],"filingNote":"Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property.","id":"vendor-agreement","shelf":"agreements"}
---
VENDOR AGREEMENT

This Vendor Agreement is made on {{effectiveDate|date}} BETWEEN

**{{company.name}}**, a {{#if company.entityType == "LLP"}}limited liability partnership registered under the Limited Liability Partnership Act, 2008 with LLPIN {{company.cin}}{{else}}company incorporated under the Companies Act, 2013 with CIN {{company.cin}}{{/if}}, having its registered office at {{company.address}} (the "**Company**", which expression shall include its successors and permitted assigns) (the "**Buyer**");

AND

**{{cpName}}**, {{#if cpType == "Individual"}}an individual residing at {{cpAddress}}{{#if cpId}} (PAN: {{cpId}}){{/if}}{{else}}{{#if cpType == "Company"}}a company incorporated under the laws of India{{/if}}{{#if cpType == "LLP"}}a limited liability partnership registered in India{{/if}}{{#if cpType == "Partnership firm"}}a partnership firm{{/if}}{{#if cpType == "Sole proprietorship"}}a sole proprietorship{{/if}}{{#if cpId}} ({{cpId}}){{/if}} having its principal place of business at {{cpAddress}}{{/if}} (the "**Vendor**").

**1. Supply.** The Vendor shall supply the following (the "**Deliverables**") as per purchase orders issued by the Company from time to time:
{{supply|list}}

**2. Price.** The price is {{price|money}} ({{price|words}}) {{priceBasis}}, exclusive of GST. Prices are fixed for the term unless agreed in writing.

**3. Invoicing and GST.** The Vendor shall issue GST-compliant tax invoices, file its GST returns on time and correctly report the Company's GSTIN so that the Company can claim input tax credit. If credit is denied because of the Vendor's default, the Vendor shall reimburse the tax, interest and penalty.

**4. Payment.** The Company shall pay undisputed invoices within {{paymentDays|or:30}} days of receipt, after deducting tax at source as applicable. If the Vendor is a micro or small enterprise registered on Udyam, the Company will pay within the time required by the MSMED Act, 2006.

**5. Delivery and acceptance.** The Vendor shall deliver on the agreed dates. The Company may reject Deliverables that do not meet the agreed specifications within 15 days of delivery. Repeated delays allow the Company to buy elsewhere at the Vendor's cost.

**6. Warranties.** The Vendor warrants that the Deliverables will be of merchantable quality, fit for purpose, free from defects for {{warrantyMonths|or:12}} months, and will not infringe any third party's rights. The Vendor shall comply with all applicable labour, tax and environmental laws.

**7. Indemnity.** The Vendor shall indemnify the Company against claims arising from defective Deliverables, infringement, or breach of law by the Vendor or its personnel.

**8. Confidentiality.** The Vendor shall keep confidential all information received from the Company.

**9. Term and termination.** This Agreement runs for {{termMonths|or:12}} months. The Company may terminate on 30 days' notice, or immediately for material breach.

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
