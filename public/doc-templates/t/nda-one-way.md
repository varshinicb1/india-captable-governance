---json
{"title":"One-way NDA","summary":"Only your company shares information, for example with a vendor, freelancer or candidate.","docCategory":"legal","law":"Indian Contract Act, 1872 · DPDP Act, 2023","tags":["nda","confidentiality","unilateral","vendor"],"popular":true,"signing":"both","fields":[{"key":"cpName","label":"Other party's name","required":true,"placeholder":"Acme Technologies Private Limited"},{"key":"cpType","label":"They are a","type":"select","options":["Company","Individual","LLP","Partnership firm","Sole proprietorship"]},{"key":"cpAddress","label":"Their address","type":"textarea","required":true,"placeholder":"Registered office or residential address"},{"key":"cpId","label":"Their CIN / LLPIN / PAN","placeholder":"Optional","advanced":true},{"key":"cpSignatory","label":"Who signs for them","placeholder":"Name and designation","showIf":"cpType!=Individual"},{"key":"effectiveDate","label":"Effective date","type":"date","default":"today","required":true},{"key":"disputeCity","label":"Courts and arbitration seat (city)","default":"=company.city","advanced":true},{"key":"purpose","label":"Why you're sharing information","type":"textarea","required":true,"default":"evaluating and providing services to the Company"},{"key":"termYears","label":"Confidentiality lasts (years)","type":"number","default":"3"}],"filingNote":"Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property.","id":"nda-one-way","shelf":"agreements"}
---
NON-DISCLOSURE AGREEMENT (ONE-WAY)

This Non-Disclosure Agreement is made on {{effectiveDate|date}} BETWEEN

**{{company.name}}**, a {{#if company.entityType == "LLP"}}limited liability partnership registered under the Limited Liability Partnership Act, 2008 with LLPIN {{company.cin}}{{else}}company incorporated under the Companies Act, 2013 with CIN {{company.cin}}{{/if}}, having its registered office at {{company.address}} (the "**Company**", which expression shall include its successors and permitted assigns) (the "**Discloser**");

AND

**{{cpName}}**, {{#if cpType == "Individual"}}an individual residing at {{cpAddress}}{{#if cpId}} (PAN: {{cpId}}){{/if}}{{else}}{{#if cpType == "Company"}}a company incorporated under the laws of India{{/if}}{{#if cpType == "LLP"}}a limited liability partnership registered in India{{/if}}{{#if cpType == "Partnership firm"}}a partnership firm{{/if}}{{#if cpType == "Sole proprietorship"}}a sole proprietorship{{/if}}{{#if cpId}} ({{cpId}}){{/if}} having its principal place of business at {{cpAddress}}{{/if}} (the "**Recipient**").

**1. Purpose.** The Company will share Confidential Information with the Recipient solely for {{purpose}} (the "**Purpose**").

**2. Confidential Information** means all non-public information disclosed by or on behalf of the Company in any form, including business, financial, technical, product, customer, employee and personal data, whether or not marked confidential. It excludes information the Recipient can show is public through no fault of its own, was lawfully known to it before disclosure, or is lawfully received from a third party without restriction.

**3. Obligations.** The Recipient shall (a) use Confidential Information only for the Purpose; (b) not disclose it to anyone except its personnel who need to know it for the Purpose and who are bound by equivalent written duties; (c) protect it with reasonable security measures; (d) not copy, reverse-engineer or decompile any materials except as needed for the Purpose; and (e) notify the Company immediately of any unauthorised use or disclosure.

**4. Personal data.** The Recipient shall process any personal data received only on the Company's instructions and in compliance with the Digital Personal Data Protection Act, 2023.

**5. Legal disclosure.** If compelled by law to disclose, the Recipient shall give prompt prior notice (where lawful) and disclose only what is legally required.

**6. Return.** On request or at the end of the Purpose, the Recipient shall return or destroy all Confidential Information and certify this in writing.

**7. Ownership.** All Confidential Information and any work product derived from it remains the Company's property. No licence is granted.

**8. Term.** These obligations last {{termYears|or:3}} years from the Effective Date, and indefinitely for trade secrets and source code.

**9. Remedies.** The Recipient agrees that breach may cause irreparable harm, and that the Company may seek injunctive relief and specific performance in addition to damages. The Recipient shall indemnify the Company for losses caused by its breach.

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
