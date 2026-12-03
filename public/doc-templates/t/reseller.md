---json
{"title":"Reseller / distributor agreement","summary":"A partner buys from you and resells to their customers at their own margin.","docCategory":"legal","law":"Indian Contract Act, 1872 · Competition Act, 2002 · CGST Act, 2017","tags":["reseller","distributor","channel partner","dealer","var"],"signing":"both","fields":[{"key":"cpName","label":"Other party's name","required":true,"placeholder":"Acme Technologies Private Limited"},{"key":"cpType","label":"They are a","type":"select","options":["Company","Individual","LLP","Partnership firm","Sole proprietorship"]},{"key":"cpAddress","label":"Their address","type":"textarea","required":true,"placeholder":"Registered office or residential address"},{"key":"cpId","label":"Their CIN / LLPIN / PAN","placeholder":"Optional","advanced":true},{"key":"cpSignatory","label":"Who signs for them","placeholder":"Name and designation","showIf":"cpType!=Individual"},{"key":"effectiveDate","label":"Effective date","type":"date","default":"today","required":true},{"key":"disputeCity","label":"Courts and arbitration seat (city)","default":"=company.city","advanced":true},{"key":"products","label":"Products they can resell","type":"textarea","required":true},{"key":"territory","label":"Territory","default":"India"},{"key":"discountPct","label":"Their discount off list price (%)","type":"percent","default":"20"},{"key":"target","label":"Annual purchase target (optional)","type":"money","advanced":true},{"key":"exclusive","label":"Exclusive in the territory","type":"toggle","default":"no"},{"key":"termMonths","label":"Term (months)","type":"number","default":"12"}],"filingNote":"Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property.","id":"reseller","shelf":"partners"}
---
RESELLER AGREEMENT

This Agreement is made on {{effectiveDate|date}} BETWEEN

**{{company.name}}**, a {{#if company.entityType == "LLP"}}limited liability partnership registered under the Limited Liability Partnership Act, 2008 with LLPIN {{company.cin}}{{else}}company incorporated under the Companies Act, 2013 with CIN {{company.cin}}{{/if}}, having its registered office at {{company.address}} (the "**Company**", which expression shall include its successors and permitted assigns);

AND

**{{cpName}}**, {{#if cpType == "Individual"}}an individual residing at {{cpAddress}}{{#if cpId}} (PAN: {{cpId}}){{/if}}{{else}}{{#if cpType == "Company"}}a company incorporated under the laws of India{{/if}}{{#if cpType == "LLP"}}a limited liability partnership registered in India{{/if}}{{#if cpType == "Partnership firm"}}a partnership firm{{/if}}{{#if cpType == "Sole proprietorship"}}a sole proprietorship{{/if}}{{#if cpId}} ({{cpId}}){{/if}} having its principal place of business at {{cpAddress}}{{/if}} (the "**Reseller**").

**1. Appointment.** The Company appoints the Reseller as its {{#if exclusive}}exclusive{{else}}non-exclusive{{/if}} reseller of the following (the "**Products**") in {{territory|or:India}}:
{{products|list}}

**2. Buying and pricing.** The Reseller buys Products from the Company at the Company's list price less {{discountPct}}%, plus GST. The Reseller is free to set its own resale prices. Payment is due within 30 days of invoice.
{{#if target}}
**3. Target.** The Reseller shall use best efforts to buy at least {{target|money}} of Products each year. If it does not, the Company may make the appointment non-exclusive or terminate on 30 days' notice.
{{else}}
**3. Efforts.** The Reseller shall use reasonable efforts to market the Products.
{{/if}}
**4. Customer terms.** For software or online services, the Reseller shall ensure each end customer accepts the Company's end-user terms before use. The Reseller gives no warranty on the Company's behalf beyond the Company's published warranty.

**5. Brand.** The Company grants the Reseller a non-exclusive licence to use its trade marks solely to market the Products, following its brand guidelines. All goodwill belongs to the Company.

**6. Compliance.** Each party complies with applicable laws, including the Competition Act, 2002, anti-bribery laws and the Digital Personal Data Protection Act, 2023.

**7. Confidentiality.** Pricing, customer data and the terms of this Agreement are confidential.

**8. Term and termination.** {{termMonths|or:12}} months, renewing yearly unless either party gives 60 days' notice. Either party may terminate for material breach not cured in 30 days. On termination the Reseller stops marketing the Products, but existing customer subscriptions continue on the Company's terms.

**9. Liability.** Neither party is liable for indirect loss. Liability is capped at the amounts paid in the previous 12 months, except for fraud and confidentiality breaches.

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
