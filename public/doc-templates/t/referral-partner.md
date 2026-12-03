---json
{"title":"Referral partner agreement","summary":"Someone introduces customers and earns a one-time or recurring referral fee.","docCategory":"legal","law":"Indian Contract Act, 1872","tags":["referral","introducer","finder's fee","affiliate","commission"],"signing":"both","fields":[{"key":"cpName","label":"Other party's name","required":true,"placeholder":"Acme Technologies Private Limited"},{"key":"cpType","label":"They are a","type":"select","options":["Company","Individual","LLP","Partnership firm","Sole proprietorship"]},{"key":"cpAddress","label":"Their address","type":"textarea","required":true,"placeholder":"Registered office or residential address"},{"key":"cpId","label":"Their CIN / LLPIN / PAN","placeholder":"Optional","advanced":true},{"key":"cpSignatory","label":"Who signs for them","placeholder":"Name and designation","showIf":"cpType!=Individual"},{"key":"effectiveDate","label":"Effective date","type":"date","default":"today","required":true},{"key":"disputeCity","label":"Courts and arbitration seat (city)","default":"=company.city","advanced":true},{"key":"feeType","label":"Referral fee is","type":"select","options":["a percentage of first-year revenue","a fixed amount per customer"]},{"key":"feePct","label":"Percentage","type":"percent","default":"10","showIf":"feeType=a percentage of first-year revenue"},{"key":"feeFixed","label":"Fixed amount per customer","type":"money","showIf":"feeType=a fixed amount per customer"},{"key":"registrationDays","label":"A referral stays valid for (days)","type":"number","default":"90"}],"filingNote":"Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property.","id":"referral-partner","shelf":"partners"}
---
REFERRAL PARTNER AGREEMENT

This Agreement is made on {{effectiveDate|date}} BETWEEN

**{{company.name}}**, a {{#if company.entityType == "LLP"}}limited liability partnership registered under the Limited Liability Partnership Act, 2008 with LLPIN {{company.cin}}{{else}}company incorporated under the Companies Act, 2013 with CIN {{company.cin}}{{/if}}, having its registered office at {{company.address}} (the "**Company**", which expression shall include its successors and permitted assigns);

AND

**{{cpName}}**, {{#if cpType == "Individual"}}an individual residing at {{cpAddress}}{{#if cpId}} (PAN: {{cpId}}){{/if}}{{else}}{{#if cpType == "Company"}}a company incorporated under the laws of India{{/if}}{{#if cpType == "LLP"}}a limited liability partnership registered in India{{/if}}{{#if cpType == "Partnership firm"}}a partnership firm{{/if}}{{#if cpType == "Sole proprietorship"}}a sole proprietorship{{/if}}{{#if cpId}} ({{cpId}}){{/if}} having its principal place of business at {{cpAddress}}{{/if}} (the "**Referral Partner**").

**1. Referrals.** The Referral Partner may introduce prospective customers to the Company by submitting their details by email or through the Company's partner form ("**Referral**"). A Referral is accepted if the prospect is not already a customer or in active discussion with the Company, and the Company confirms acceptance in writing.

**2. Referral fee.** If an accepted Referral signs a paid contract with the Company within {{registrationDays|or:90}} days of acceptance, the Company shall pay {{#if feeType == "a fixed amount per customer"}}{{feeFixed|money}} per customer{{else}}{{feePct}}% of Net Revenue received from that customer in the first 12 months{{/if}}. "Net Revenue" excludes taxes, refunds and credits. Fees are paid within 30 days after the Company receives payment, against an invoice (with GST if applicable) and after tax deduction at source.

**3. No authority.** The Referral Partner is an independent party, may not make commitments on the Company's behalf, and shall describe the Company's products accurately.

**4. Compliance.** The Referral Partner shall not offer any bribe or improper inducement and shall obtain any consent needed under the Digital Personal Data Protection Act, 2023 before sharing a prospect's personal data.

**5. Confidentiality.** Each party shall keep the other's non-public information confidential.

**6. Term.** Either party may end this Agreement on 30 days' notice. Fees for Referrals that sign within the validity period remain payable.

**7. GENERAL**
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
