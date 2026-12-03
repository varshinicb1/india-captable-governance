---json
{
  "title": "One-way NDA",
  "summary": "Only your company shares information, for example with a vendor, freelancer or candidate.",
  "docCategory": "legal",
  "law": "Indian Contract Act, 1872 · DPDP Act, 2023",
  "tags": [
    "nda",
    "confidentiality",
    "unilateral",
    "vendor"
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
      "default": "evaluating and providing services to the Company"
    },
    {
      "key": "termYears",
      "label": "Confidentiality lasts (years)",
      "type": "number",
      "default": "3"
    }
  ],
  "filingNote": "Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property."
}
---
NON-DISCLOSURE AGREEMENT (ONE-WAY)

This Non-Disclosure Agreement is made on {{effectiveDate|date}} BETWEEN

{{> company-party}} (the "**Discloser**");

AND

{{> cp-party}} (the "**Recipient**").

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
{{> boilerplate}}

{{> company-sign}}

{{> cp-sign}}
