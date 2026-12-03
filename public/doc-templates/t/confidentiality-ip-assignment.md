---json
{"title":"Employee confidentiality and invention assignment","summary":"Makes sure everything an employee builds belongs to the company. Investors check for this in due diligence.","docCategory":"legal","law":"Copyright Act, 1957 (ss.17-19) · Patents Act, 1970 · Indian Contract Act, 1872 (s.27)","tags":["piia","ciia","ip assignment","confidentiality","invention"],"popular":true,"signing":"both","fields":[{"key":"personName","label":"Employee's full name","required":true,"placeholder":"Ananya Rao"},{"key":"personAddress","label":"Employee's address","type":"textarea","advanced":true},{"key":"designation","label":"Designation","required":true,"placeholder":"Product Manager"},{"key":"department","label":"Team","placeholder":"Product","advanced":true},{"key":"effectiveDate","label":"Effective date","type":"date","default":"today"},{"key":"priorInventions","label":"Things they built before joining that they keep","type":"textarea","default":"None"}],"filingNote":"Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property.","id":"confidentiality-ip-assignment","shelf":"people"}
---
CONFIDENTIALITY AND INVENTION ASSIGNMENT AGREEMENT

This Agreement is made on {{effectiveDate|date}} between **{{company.name}}**, a {{#if company.entityType == "LLP"}}limited liability partnership registered under the Limited Liability Partnership Act, 2008 with LLPIN {{company.cin}}{{else}}company incorporated under the Companies Act, 2013 with CIN {{company.cin}}{{/if}}, having its registered office at {{company.address}} (the "**Company**", which expression shall include its successors and permitted assigns) and **{{personName}}**{{#if personAddress}}, residing at {{personAddress}}{{/if}} (the "**Employee**"), employed as {{designation}}.

In consideration of employment and the salary paid, the Employee agrees as follows.

**1. Confidential Information.** The Employee shall keep confidential, during employment and after it ends, all non-public information about the Company and its customers, partners, investors and employees, including source code, product plans, financial data, customer data and trade secrets, and shall use it only to perform their duties.

**2. Inventions.** "Inventions" means all inventions, software, code, designs, works of authorship, data, improvements, know-how and other intellectual property that the Employee creates, alone or with others, during employment that (a) relate to the Company's business or research, (b) result from work done for the Company, or (c) use the Company's time, equipment, information or resources.

**3. Assignment.** The Employee hereby assigns to the Company all rights, title and interest in all Inventions, worldwide, from the moment of creation. For copyright, this is an assignment under Section 18 of the Copyright Act, 1957; it is for the full term of copyright, worldwide, for all modes of exploitation, and the consideration is the salary paid. Section 19(4) shall not apply to cause the assignment to lapse. To the extent the law allows, the Employee waives moral rights against the Company and its licensees.

**4. Disclosure and help.** The Employee shall promptly disclose all Inventions to the Company, and during and after employment shall sign all documents and do all acts reasonably needed to register and protect the Company's rights, at the Company's cost.

**5. Prior inventions.** The following belong to the Employee and are excluded: {{priorInventions|or:None}}. If the Employee uses any of them in Company work, the Employee grants the Company a perpetual, royalty-free, worldwide licence to use them as part of that work.

**6. Open source and third-party material.** The Employee shall not include third-party or open-source code in Company work except under the Company's open-source policy.

**7. Return of property.** On leaving, or on request, the Employee shall return all Company property, devices, documents and data and delete Company data from personal devices.

**8. Non-solicitation.** For 12 months after leaving, the Employee shall not solicit any employee of the Company to leave, or any customer with whom the Employee dealt to reduce its business with the Company. Nothing here restrains the Employee from carrying on any lawful profession, trade or business after employment ends.

**9. Remedies.** Breach may cause irreparable harm. The Company may seek injunctions in addition to damages.

**10. Law.** Governed by the laws of India. Courts at {{company.city|or:the Company's registered office}} have jurisdiction.

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

**Employee**

______________________________
{{personName}}
