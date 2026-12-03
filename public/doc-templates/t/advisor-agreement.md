---json
{"title":"Advisor agreement (with equity)","summary":"Bring on a startup advisor with phantom equity, shares or a fee that vests monthly, an optional cliff, and a clear time commitment.","docCategory":"legal","law":"Indian Contract Act, 1872 · Companies Act, 2013 (ss.42, 62)","tags":["advisor","advisory board","mentor","equity","vesting","fast"],"popular":true,"signing":"both","fields":[{"key":"effectiveDate","label":"Effective date","type":"date","default":"today","required":true},{"key":"disputeCity","label":"Courts and arbitration seat (city)","default":"=company.city","advanced":true},{"key":"advisorName","label":"Advisor's name","required":true},{"key":"advisorAddress","label":"Advisor's address","type":"textarea"},{"key":"focus","label":"What they'll help with","type":"textarea","required":true,"default":"Go-to-market strategy\nFundraising introductions\nHiring senior leaders"},{"key":"commitment","label":"Time commitment","default":"one 1-hour meeting a month and reasonable email or phone availability"},{"key":"equityForm","label":"Equity as","type":"select","options":["Phantom equity (cash on exit)","Shares at fair value","ESOP (advisor is also an employee or director)","Cash fee only"],"help":"Indian law allows ESOPs and sweat equity only for employees and directors, so outside advisors usually get phantom equity or buy shares at fair value."},{"key":"equityAmount","label":"Number of units / shares / options","type":"number","default":"10000","showIf":"equityForm!=Cash fee only"},{"key":"equityPct","label":"That is about (% fully diluted)","type":"percent","default":"0.25","showIf":"equityForm!=Cash fee only"},{"key":"vestMonths","label":"Vesting period (months)","type":"number","default":"24","showIf":"equityForm!=Cash fee only"},{"key":"cliffMonths","label":"Cliff (months, 0 for none)","type":"number","default":"3","showIf":"equityForm!=Cash fee only"},{"key":"advisorRole","label":"Advisor is a","type":"select","options":["employee","director"],"showIf":"equityForm=ESOP (advisor is also an employee or director)"},{"key":"fee","label":"Monthly cash fee (optional)","type":"money"},{"key":"accelerate","label":"Full vesting if the company is acquired","type":"toggle","default":"yes","advanced":true}],"filingNote":"Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property.","id":"advisor-agreement","shelf":"advisors"}
---
ADVISOR AGREEMENT

This Advisor Agreement is made on {{effectiveDate|date}} BETWEEN

**{{company.name}}**, a {{#if company.entityType == "LLP"}}limited liability partnership registered under the Limited Liability Partnership Act, 2008 with LLPIN {{company.cin}}{{else}}company incorporated under the Companies Act, 2013 with CIN {{company.cin}}{{/if}}, having its registered office at {{company.address}} (the "**Company**", which expression shall include its successors and permitted assigns);

AND

**{{advisorName}}**{{#if advisorAddress}}, residing at {{advisorAddress}}{{/if}} (the "**Advisor**").

**1. SERVICES**
The Advisor will advise the Company on:
{{focus|list}}
The Advisor expects to spend {{commitment}}. The Advisor is free to decide how to provide the advice.

**2. COMPENSATION**
{{#if equityForm == "Cash fee only"}}2.1 The Company shall pay the Advisor {{fee|money}} per month against an invoice, after deduction of tax at source as applicable.
2.2 The Company shall reimburse reasonable pre-approved expenses. The Advisor is responsible for their own taxes.
{{else}}{{#if equityForm == "Phantom equity (cash on exit)"}}2.1 The Company grants the Advisor {{equityAmount|num}} phantom units, each tracking the value of one equity share of the Company and representing about {{equityPct}}% of the Company on a fully diluted basis today (the "**Advisor Equity**"). Phantom units are not shares and carry no voting or shareholder rights. On a Liquidity Event (sale of more than 50% of the Company's shares or substantially all its assets, or an initial public offering), the Company shall pay the Advisor in cash, within 60 days, the value of vested units at the price per share in that event, less applicable taxes.{{/if}}{{#if equityForm == "Shares at fair value"}}2.1 Subject to approval by the Board and the shareholders (private placement under Section 42 or preferential allotment under Section 62(1)(c) of the Companies Act, 2013, as applicable), the Company shall offer the Advisor {{equityAmount|num}} equity shares, about {{equityPct}}% of the Company on a fully diluted basis today (the "**Advisor Equity**"), at their fair market value determined by a registered valuer. Unvested shares are subject to a right of the Company (or its nominee) to buy them back at the lower of the price paid and fair market value if this Agreement ends, to the extent permitted by law and the Articles.{{/if}}{{#if equityForm == "ESOP (advisor is also an employee or director)"}}2.1 The Advisor is an {{advisorRole|or:employee}} of the Company. Subject to Board approval, the Company shall grant the Advisor {{equityAmount|num}} stock options under its Employee Stock Option Plan, about {{equityPct}}% of the Company on a fully diluted basis today (the "**Advisor Equity**"), on the terms of the plan and a grant letter. Under the Companies (Share Capital and Debentures) Rules, 2014, options vest no earlier than one year from grant.{{/if}}
2.2 **Vesting.** The Advisor Equity vests in equal monthly instalments over {{vestMonths|or:24}} months from the Effective Date{{#if cliffMonths}}, subject to a {{cliffMonths}}-month cliff: nothing vests if this Agreement ends before {{cliffMonths}} months, and on completion of the cliff the instalments for that period vest at once{{/if}}. Vesting stops when this Agreement ends.
{{#if accelerate}}2.3 **Acquisition.** If the Company is acquired (by sale of more than 50% of its shares or substantially all its assets) while the Advisor is engaged, all unvested Advisor Equity vests immediately before completion.
{{/if}}2.4 Where the law does not permit the arrangement above, the parties will agree an equivalent arrangement in good faith.
{{#if fee}}2.5 In addition, the Company shall pay the Advisor {{fee|money}} per month, after tax deduction at source as applicable.
{{/if}}{{/if}}{{#if equityForm != "Cash fee only"}}{{#if fee}}2.6{{else}}2.5{{/if}} The Company shall reimburse reasonable pre-approved expenses. The Advisor is responsible for their own taxes.{{/if}}

**3. INDEPENDENT ADVISOR**
The Advisor is not an employee, director or officer of the Company, has no authority to bind it, and is not entitled to employee benefits.

**4. CONFIDENTIALITY**
The Advisor shall keep confidential all non-public information of the Company and use it only to advise the Company, during the term and for 3 years after (indefinitely for trade secrets).

**5. INTELLECTUAL PROPERTY**
Any ideas, work or material the Advisor creates specifically for the Company belongs to the Company. The Advisor assigns to the Company, from creation, worldwide and for the full term of protection, all rights in it, including the rights to reproduce, adapt, publish and commercially exploit it (sections 18 and 19, Copyright Act, 1957). The Advisor keeps general knowledge and skills.

**6. CONFLICTS**
The Advisor will tell the Company about any advisory or board role with a competing business. The Advisor confirms this Agreement does not conflict with any other obligation they have.

**7. TERM**
This Agreement lasts {{vestMonths|or:24}} months unless extended. Either party may end it at any time on 15 days' written notice. Clauses 4 and 5 survive.

**8. GENERAL**
(a) **Governing law and disputes.** This Agreement is governed by the laws of India. The parties will first try to settle any dispute by good-faith discussion for 30 days. Failing that, the dispute shall be referred to arbitration by a sole arbitrator appointed by mutual consent under the Arbitration and Conciliation Act, 1996. The seat and venue of arbitration shall be {{disputeCity|or:the city of the Company's registered office}}, and the language shall be English. Subject to this, the courts at {{disputeCity|or:the city of the Company's registered office}} shall have exclusive jurisdiction.

(b) **Notices.** Notices must be in writing and delivered by hand, registered post, courier or email to the addresses set out above (or as updated by notice). Email notices are effective when sent, unless a bounce-back is received.

(c) **Entire agreement and amendment.** This Agreement is the entire agreement between the parties on its subject and supersedes all earlier discussions. It may be amended only in writing signed by both parties.

(d) **Assignment.** Neither party may assign this Agreement without the other's prior written consent, except that the Company may assign it to an affiliate or to a successor of its business.

(e) **Severability and waiver.** If any provision is held invalid, the rest remains in force. A failure or delay to enforce a right is not a waiver of it.

(f) **Independent parties.** Nothing in this Agreement creates a partnership, joint venture, agency or employment relationship unless expressly stated.

(g) **Counterparts and electronic signature.** This Agreement may be signed in counterparts and by electronic signature in accordance with the Information Technology Act, 2000, each of which is an original.

(h) **Stamp duty.** The party named in the applicable State stamp law (or, failing that, the Company) shall bear the stamp duty on this Agreement.

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

**Advisor**

______________________________
{{advisorName}}
