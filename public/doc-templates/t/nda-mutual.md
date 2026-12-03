---json
{"title":"Mutual NDA","summary":"Both sides share confidential information, for example before a partnership, investment or deal.","docCategory":"legal","law":"Indian Contract Act, 1872 · IT Act, 2000 · DPDP Act, 2023","tags":["nda","confidentiality","non-disclosure","mutual"],"popular":true,"signing":"both","fields":[{"key":"cpName","label":"Other party's name","required":true,"placeholder":"Acme Technologies Private Limited"},{"key":"cpType","label":"They are a","type":"select","options":["Company","Individual","LLP","Partnership firm","Sole proprietorship"]},{"key":"cpAddress","label":"Their address","type":"textarea","required":true,"placeholder":"Registered office or residential address"},{"key":"cpId","label":"Their CIN / LLPIN / PAN","placeholder":"Optional","advanced":true},{"key":"cpSignatory","label":"Who signs for them","placeholder":"Name and designation","showIf":"cpType!=Individual"},{"key":"effectiveDate","label":"Effective date","type":"date","default":"today","required":true},{"key":"disputeCity","label":"Courts and arbitration seat (city)","default":"=company.city","advanced":true},{"key":"purpose","label":"Why you're sharing information","type":"textarea","required":true,"default":"evaluating a possible business relationship between the parties"},{"key":"termYears","label":"Confidentiality lasts (years)","type":"number","default":"3"},{"key":"nonSolicit","label":"Include a 12-month no-poaching clause","type":"toggle","default":"no","advanced":true}],"filingNote":"Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property.","id":"nda-mutual","shelf":"agreements"}
---
MUTUAL NON-DISCLOSURE AGREEMENT

This Mutual Non-Disclosure Agreement (the "**Agreement**") is made on {{effectiveDate|date}} (the "**Effective Date**")

BETWEEN

**{{company.name}}**, a {{#if company.entityType == "LLP"}}limited liability partnership registered under the Limited Liability Partnership Act, 2008 with LLPIN {{company.cin}}{{else}}company incorporated under the Companies Act, 2013 with CIN {{company.cin}}{{/if}}, having its registered office at {{company.address}} (the "**Company**", which expression shall include its successors and permitted assigns);

AND

**{{cpName}}**, {{#if cpType == "Individual"}}an individual residing at {{cpAddress}}{{#if cpId}} (PAN: {{cpId}}){{/if}}{{else}}{{#if cpType == "Company"}}a company incorporated under the laws of India{{/if}}{{#if cpType == "LLP"}}a limited liability partnership registered in India{{/if}}{{#if cpType == "Partnership firm"}}a partnership firm{{/if}}{{#if cpType == "Sole proprietorship"}}a sole proprietorship{{/if}}{{#if cpId}} ({{cpId}}){{/if}} having its principal place of business at {{cpAddress}}{{/if}} (the "**Counterparty**").

The Company and the Counterparty are each a "**Party**" and together the "**Parties**". Each Party may disclose ("**Discloser**") or receive ("**Recipient**") Confidential Information.

**1. PURPOSE**
The Parties wish to share information solely for {{purpose}} (the "**Purpose**").

**2. CONFIDENTIAL INFORMATION**
"Confidential Information" means all non-public information disclosed by or on behalf of the Discloser, in any form, whether or not marked confidential, including business plans, financial information, cap tables, customer and vendor lists, pricing, product roadmaps, source code, algorithms, designs, know-how, personal data and the terms of this Agreement.

It does not include information that the Recipient can show (a) is or becomes public through no breach by the Recipient; (b) was lawfully known to the Recipient before disclosure without a duty of confidence; (c) is lawfully received from a third party without restriction; or (d) is independently developed without use of the Confidential Information.

**3. OBLIGATIONS**
The Recipient shall: (a) use Confidential Information only for the Purpose; (b) protect it with at least the care it uses for its own confidential information, and no less than reasonable care; (c) disclose it only to its directors, employees, advisers, investors and lenders who need to know it for the Purpose and are bound by confidentiality duties at least as strict as these; and (d) be responsible for any breach by those persons.

**4. REQUIRED DISCLOSURE**
If the Recipient is required by law, regulation, court or stock exchange to disclose Confidential Information, it shall (where lawful) give the Discloser prompt notice, cooperate in seeking protection, and disclose only the minimum required.

**5. PERSONAL DATA**
Where Confidential Information includes personal data, the Recipient shall process it only for the Purpose and in compliance with the Digital Personal Data Protection Act, 2023 and the rules under it, and shall notify the Discloser without undue delay of any personal data breach.

**6. RETURN AND DESTRUCTION**
On written request, or when the Purpose ends, the Recipient shall promptly return or destroy all Confidential Information and confirm this in writing, except copies retained in automatic backups or as required by law, which remain confidential.

**7. NO LICENCE OR OBLIGATION**
All Confidential Information remains the property of the Discloser. No licence or right is granted except as stated. Information is provided "as is". Neither Party is obliged to enter into any further transaction.

**8. TERM**
This Agreement covers disclosures made within one year from the Effective Date. The obligations of confidentiality survive for {{termYears|or:3}} years from the date of each disclosure, and for trade secrets and source code, for as long as the information remains a trade secret.

**9. REMEDIES**
Unauthorised use or disclosure may cause irreparable harm for which damages are not an adequate remedy. The Discloser is entitled to seek injunctive relief, including under the Specific Relief Act, 1963, in addition to any other remedy.

**10. GENERAL**
(a) **Governing law and disputes.** This Agreement is governed by the laws of India. The parties will first try to settle any dispute by good-faith discussion for 30 days. Failing that, the dispute shall be referred to arbitration by a sole arbitrator appointed by mutual consent under the Arbitration and Conciliation Act, 1996. The seat and venue of arbitration shall be {{disputeCity|or:the city of the Company's registered office}}, and the language shall be English. Subject to this, the courts at {{disputeCity|or:the city of the Company's registered office}} shall have exclusive jurisdiction.

(b) **Notices.** Notices must be in writing and delivered by hand, registered post, courier or email to the addresses set out above (or as updated by notice). Email notices are effective when sent, unless a bounce-back is received.

(c) **Entire agreement and amendment.** This Agreement is the entire agreement between the parties on its subject and supersedes all earlier discussions. It may be amended only in writing signed by both parties.

(d) **Assignment.** Neither party may assign this Agreement without the other's prior written consent, except that the Company may assign it to an affiliate or to a successor of its business.

(e) **Severability and waiver.** If any provision is held invalid, the rest remains in force. A failure or delay to enforce a right is not a waiver of it.

(f) **Independent parties.** Nothing in this Agreement creates a partnership, joint venture, agency or employment relationship unless expressly stated.

(g) **Counterparts and electronic signature.** This Agreement may be signed in counterparts and by electronic signature in accordance with the Information Technology Act, 2000, each of which is an original.

(h) **Stamp duty.** The party named in the applicable State stamp law (or, failing that, the Company) shall bear the stamp duty on this Agreement.

{{#if nonSolicit}}
**11. NO SOLICITATION**
For 12 months from the Effective Date, neither Party shall directly solicit for employment any employee of the other Party with whom it had contact in connection with the Purpose. General advertisements not targeted at such employees are not a breach.
{{/if}}

IN WITNESS WHEREOF the Parties have signed this Agreement on the Effective Date.

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

{{#if cpType == "Individual"}}**{{cpName}}**

______________________________
Signature{{else}}For and on behalf of **{{cpName}}**

______________________________
Name and designation: {{cpSignatory|or:Authorised signatory}}{{/if}}
