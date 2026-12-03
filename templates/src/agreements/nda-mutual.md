---json
{
  "title": "Mutual NDA",
  "summary": "Both sides share confidential information, for example before a partnership, investment or deal.",
  "docCategory": "legal",
  "law": "Indian Contract Act, 1872 · IT Act, 2000 · DPDP Act, 2023",
  "tags": [
    "nda",
    "confidentiality",
    "non-disclosure",
    "mutual"
  ],
  "popular": true,
  "signing": "both",
  "fieldSets": [
    "counterparty",
    "agreementTerms"
  ],
  "fields": [
    {
      "key": "purpose",
      "label": "Why you're sharing information",
      "type": "textarea",
      "required": true,
      "default": "evaluating a possible business relationship between the parties"
    },
    {
      "key": "termYears",
      "label": "Confidentiality lasts (years)",
      "type": "number",
      "default": "3"
    },
    {
      "key": "nonSolicit",
      "label": "Include a 12-month no-poaching clause",
      "type": "toggle",
      "default": "no",
      "advanced": true
    }
  ],
  "filingNote": "Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property."
}
---
MUTUAL NON-DISCLOSURE AGREEMENT

This Mutual Non-Disclosure Agreement (the "**Agreement**") is made on {{effectiveDate|date}} (the "**Effective Date**")

BETWEEN

{{> company-party}};

AND

{{> cp-party}} (the "**Counterparty**").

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
{{> boilerplate}}

{{#if nonSolicit}}
**11. NO SOLICITATION**
For 12 months from the Effective Date, neither Party shall directly solicit for employment any employee of the other Party with whom it had contact in connection with the Purpose. General advertisements not targeted at such employees are not a breach.
{{/if}}

IN WITNESS WHEREOF the Parties have signed this Agreement on the Effective Date.

{{> company-sign}}

{{> cp-sign}}
