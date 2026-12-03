---json
{"title":"Consultant / independent contractor agreement","summary":"Engage a consultant or freelancer: scope, fees, GST and TDS, IP assignment, no employment relationship.","docCategory":"legal","law":"Indian Contract Act, 1872 · Copyright Act, 1957 (s.18) · CGST Act, 2017","tags":["consultant","freelancer","contractor","independent contractor","retainer","gig"],"popular":true,"signing":"both","fields":[{"key":"cpName","label":"Other party's name","required":true,"placeholder":"Acme Technologies Private Limited"},{"key":"cpType","label":"They are a","type":"select","options":["Company","Individual","LLP","Partnership firm","Sole proprietorship"],"default":"Individual"},{"key":"cpAddress","label":"Their address","type":"textarea","required":true,"placeholder":"Registered office or residential address"},{"key":"cpId","label":"Their CIN / LLPIN / PAN","placeholder":"Optional","advanced":true},{"key":"cpSignatory","label":"Who signs for them","placeholder":"Name and designation","showIf":"cpType!=Individual"},{"key":"effectiveDate","label":"Effective date","type":"date","default":"today","required":true},{"key":"disputeCity","label":"Courts and arbitration seat (city)","default":"=company.city","advanced":true},{"key":"services","label":"Work they'll do","type":"textarea","required":true},{"key":"feeBasis","label":"Paid","type":"select","options":["a monthly retainer","per milestone","per hour","a fixed project fee"]},{"key":"fee","label":"Amount","type":"money","required":true},{"key":"paymentDays","label":"Pay within (days of invoice)","type":"number","default":"15"},{"key":"termMonths","label":"Term (months)","type":"number","default":"6"},{"key":"noticeDays","label":"Notice to end (days)","type":"number","default":"15","advanced":true}],"filingNote":"Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property.","id":"consultant-agreement","shelf":"advisors"}
---
CONSULTANCY AGREEMENT

This Consultancy Agreement is made on {{effectiveDate|date}} BETWEEN

**{{company.name}}**, a {{#if company.entityType == "LLP"}}limited liability partnership registered under the Limited Liability Partnership Act, 2008 with LLPIN {{company.cin}}{{else}}company incorporated under the Companies Act, 2013 with CIN {{company.cin}}{{/if}}, having its registered office at {{company.address}} (the "**Company**", which expression shall include its successors and permitted assigns);

AND

**{{cpName}}**, {{#if cpType == "Individual"}}an individual residing at {{cpAddress}}{{#if cpId}} (PAN: {{cpId}}){{/if}}{{else}}{{#if cpType == "Company"}}a company incorporated under the laws of India{{/if}}{{#if cpType == "LLP"}}a limited liability partnership registered in India{{/if}}{{#if cpType == "Partnership firm"}}a partnership firm{{/if}}{{#if cpType == "Sole proprietorship"}}a sole proprietorship{{/if}}{{#if cpId}} ({{cpId}}){{/if}} having its principal place of business at {{cpAddress}}{{/if}} (the "**Consultant**").

**1. SERVICES**
The Consultant shall provide the following services (the "**Services**"):
{{services|list}}

**2. FEES**
2.1 The Company shall pay {{fee|money}} ({{fee|words}}) as {{feeBasis}}, plus GST if the Consultant is registered.
2.2 The Consultant shall raise an invoice (a GST tax invoice where applicable). The Company shall pay within {{paymentDays|or:15}} days, after deducting tax at source as required by the Income-tax law.
2.3 Pre-approved out-of-pocket expenses are reimbursed against receipts.

**3. INDEPENDENT CONTRACTOR**
The Consultant is an independent contractor. Nothing in this Agreement creates employment. The Consultant decides how, when and where to perform the Services, uses their own equipment unless agreed, may work for others (subject to clause 6), and is responsible for their own taxes, insurance and statutory compliance. The Consultant is not entitled to salary, provident fund, gratuity, bonus or leave.

**4. INTELLECTUAL PROPERTY**
All deliverables, code, designs, documents and other work product created for the Company ("**Work Product**") belong to the Company. The Consultant assigns to the Company, from creation and on payment of the relevant fees, all rights in the Work Product worldwide for the full term of protection, including by assignment under Section 18 of the Copyright Act, 1957, and Section 19(4) shall not apply. The Consultant waives moral rights to the extent permitted by law and shall sign any further documents needed. The Consultant's pre-existing tools are licensed to the Company on a perpetual, royalty-free basis to the extent included in the Work Product.

**5. CONFIDENTIALITY AND DATA**
The Consultant shall keep confidential all non-public information of the Company and its customers, use it only for the Services, and comply with the Digital Personal Data Protection Act, 2023 and the Company's security instructions.

**6. CONFLICTS AND NON-SOLICITATION**
The Consultant shall disclose any engagement that conflicts with the Services. During the term and for 12 months after, the Consultant shall not solicit the Company's employees or customers with whom they dealt.

**7. WARRANTIES**
The Consultant warrants that the Services will be performed with professional skill and care, and that the Work Product will be original and will not infringe third-party rights. The Consultant shall indemnify the Company against claims arising from breach of this warranty.

**8. TERM AND TERMINATION**
This Agreement lasts {{termMonths|or:6}} months from the Effective Date and may be extended in writing. Either party may terminate on {{noticeDays|or:15}} days' written notice, or immediately for material breach. The Company pays for Services properly performed up to termination. The Consultant shall hand over all Work Product and Company materials on termination.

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
