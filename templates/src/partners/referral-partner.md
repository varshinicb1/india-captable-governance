---json
{
  "title": "Referral partner agreement",
  "summary": "Someone introduces customers and earns a one-time or recurring referral fee.",
  "docCategory": "legal",
  "law": "Indian Contract Act, 1872",
  "tags": [
    "referral",
    "introducer",
    "finder's fee",
    "affiliate",
    "commission"
  ],
  "signing": "both",
  "fieldSets": [
    "counterparty",
    "agreementTerms"
  ],
  "fields": [
    {
      "key": "feeType",
      "label": "Referral fee is",
      "type": "select",
      "options": [
        "a percentage of first-year revenue",
        "a fixed amount per customer"
      ]
    },
    {
      "key": "feePct",
      "label": "Percentage",
      "type": "percent",
      "default": "10",
      "showIf": "feeType=a percentage of first-year revenue"
    },
    {
      "key": "feeFixed",
      "label": "Fixed amount per customer",
      "type": "money",
      "showIf": "feeType=a fixed amount per customer"
    },
    {
      "key": "registrationDays",
      "label": "A referral stays valid for (days)",
      "type": "number",
      "default": "90"
    }
  ],
  "filingNote": "Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property."
}
---
REFERRAL PARTNER AGREEMENT

This Agreement is made on {{effectiveDate|date}} BETWEEN

{{> company-party}};

AND

{{> cp-party}} (the "**Referral Partner**").

**1. Referrals.** The Referral Partner may introduce prospective customers to the Company by submitting their details by email or through the Company's partner form ("**Referral**"). A Referral is accepted if the prospect is not already a customer or in active discussion with the Company, and the Company confirms acceptance in writing.

**2. Referral fee.** If an accepted Referral signs a paid contract with the Company within {{registrationDays|or:90}} days of acceptance, the Company shall pay {{#if feeType == "a fixed amount per customer"}}{{feeFixed|money}} per customer{{else}}{{feePct}}% of Net Revenue received from that customer in the first 12 months{{/if}}. "Net Revenue" excludes taxes, refunds and credits. Fees are paid within 30 days after the Company receives payment, against an invoice (with GST if applicable) and after tax deduction at source.

**3. No authority.** The Referral Partner is an independent party, may not make commitments on the Company's behalf, and shall describe the Company's products accurately.

**4. Compliance.** The Referral Partner shall not offer any bribe or improper inducement and shall obtain any consent needed under the Digital Personal Data Protection Act, 2023 before sharing a prospect's personal data.

**5. Confidentiality.** Each party shall keep the other's non-public information confidential.

**6. Term.** Either party may end this Agreement on 30 days' notice. Fees for Referrals that sign within the validity period remain payable.

**7. GENERAL**
{{> boilerplate}}

{{> company-sign}}

{{> cp-sign}}
