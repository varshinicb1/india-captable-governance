---json
{
  "title": "Founders' agreement",
  "summary": "Roles, equity split, vesting, IP, decision-making and what happens if a founder leaves.",
  "docCategory": "legal",
  "law": "Indian Contract Act, 1872 · Companies Act, 2013",
  "tags": [
    "founders",
    "co-founder",
    "vesting",
    "equity split",
    "founder agreement"
  ],
  "popular": true,
  "signing": "individual",
  "fieldSets": [
    "agreementTerms"
  ],
  "fields": [
    {
      "key": "founders",
      "label": "Founders: name, role, shareholding (%)",
      "type": "textarea",
      "required": true,
      "placeholder": "Priya Sharma, CEO, 50%\nArjun Mehta, CTO, 50%"
    },
    {
      "key": "vestYears",
      "label": "Founder shares vest over (years)",
      "type": "number",
      "default": "4"
    },
    {
      "key": "cliffMonths",
      "label": "Cliff (months)",
      "type": "number",
      "default": "12"
    },
    {
      "key": "vestingStart",
      "label": "Vesting starts from",
      "type": "date",
      "default": "today"
    },
    {
      "key": "goodLeaverPrice",
      "label": "Good leaver: unvested shares bought back at",
      "type": "select",
      "options": [
        "fair market value",
        "face value"
      ]
    },
    {
      "key": "badLeaverPrice",
      "label": "Bad leaver: all shares bought back at",
      "type": "select",
      "options": [
        "face value",
        "lower of cost and fair market value"
      ]
    },
    {
      "key": "reserved",
      "label": "Decisions needing all founders",
      "type": "textarea",
      "default": "Raising equity or debt above ₹25 lakh\nIssuing or transferring shares\nHiring or firing a CXO\nSelling the company or its main assets\nChanging the business"
    },
    {
      "key": "nonCompeteMonths",
      "label": "No competing business while a founder",
      "type": "toggle",
      "default": "yes",
      "advanced": true
    }
  ],
  "filingNote": "Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property."
}
---
FOUNDERS' AGREEMENT

This Founders' Agreement is made on {{effectiveDate|date}} among the persons listed below (each a "**Founder**") and {{> company-party}}.

**Founders**
{{founders|list}}

**1. PURPOSE**
The Founders have set up the Company to build its business, and want to record how they will work together, own the Company and handle a Founder leaving.

**2. ROLES AND TIME**
Each Founder will work full-time for the Company in the role listed above and devote their business time and attention to it. Roles may change by agreement of the Founders and the Board.

**3. EQUITY AND VESTING**
3.1 Each Founder holds (or will subscribe for) the percentage of the Company's equity shares listed above ("**Founder Shares**").
3.2 Founder Shares vest over {{vestYears|or:4}} years from {{vestingStart|date}}: 25% after a {{cliffMonths|or:12}}-month cliff and the balance in equal monthly instalments. Vesting accelerates fully on a sale of the Company if the Founder's role is terminated within 12 months after the sale.
3.3 Unvested Founder Shares remain in the Founder's name and carry full voting and dividend rights, but are subject to the buy-back rights in clause 5.
3.4 The Founders will cause the Company's Articles of Association to include these provisions so that they bind the Company.

**4. INTELLECTUAL PROPERTY**
Each Founder assigns to the Company, worldwide and for the full term of protection, all intellectual property they have created, alone or with others, relating to the Company's business, including before incorporation, and all such property they create while a Founder (for copyright, an assignment under sections 18 and 19 of the Copyright Act, 1957, covering all rights of reproduction, adaptation and commercial exploitation). Each Founder will sign any document needed to record the assignment.

**5. LEAVING THE COMPANY**
5.1 A "**Good Leaver**" is a Founder who leaves because of death, permanent incapacity, termination without cause, or resignation after the cliff with 3 months' notice.
5.2 A "**Bad Leaver**" is a Founder who resigns before the cliff, is removed for fraud, material breach of this Agreement or serious misconduct, or breaches clause 7.
5.3 When a Good Leaver leaves, the other Founders (or a person nominated by the Board, or the Company through a buy-back permitted by law) may buy their unvested Founder Shares at {{goodLeaverPrice}}. Vested shares are retained.
5.4 When a Bad Leaver leaves, the other Founders (or their nominee) may buy all their Founder Shares, vested and unvested, at {{badLeaverPrice}}.
5.5 The leaving Founder shall sign share transfer forms and resign as director within 15 days of the buy-back notice.

**6. DECISIONS**
Day-to-day decisions are made by the Founder responsible for the area. The following need the written consent of all Founders:
{{reserved|list}}
Deadlocks will first be escalated to a mediator chosen jointly. If unresolved in 30 days, clause 9(a) applies.

**7. CONFIDENTIALITY AND NON-COMPETE**
Each Founder shall keep the Company's information confidential.{{#if nonCompeteMonths}} While a Founder holds shares or works for the Company, they shall not engage in any business that competes with the Company.{{/if}} For 12 months after leaving, a Founder shall not solicit the Company's employees or customers.

**8. TRANSFERS**
No Founder may sell, pledge or otherwise transfer Founder Shares without the consent of the other Founders, except to a family trust for estate planning which remains bound by this Agreement. The other Founders have a right of first refusal on any permitted transfer and a tag-along right on a sale of control.

**9. GENERAL**
{{> boilerplate}}

{{founders|list}}

Signed by each Founder:

______________________________   ______________________________

______________________________   ______________________________

{{> company-sign}}
