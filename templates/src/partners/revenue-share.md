---json
{
  "title": "Revenue share agreement",
  "summary": "Two parties split the revenue from a product, channel or project, with reporting and audit rights.",
  "docCategory": "legal",
  "law": "Indian Contract Act, 1872 · CGST Act, 2017",
  "tags": [
    "revenue share",
    "rev share",
    "profit share",
    "collaboration",
    "white label"
  ],
  "popular": true,
  "signing": "both",
  "fieldSets": [
    "counterparty",
    "agreementTerms"
  ],
  "fields": [
    {
      "key": "arrangement",
      "label": "What revenue is being shared",
      "type": "textarea",
      "required": true,
      "placeholder": "Revenue from subscriptions to the Product sold to customers introduced through the Partner's platform"
    },
    {
      "key": "collector",
      "label": "Who collects the money from customers",
      "type": "select",
      "options": [
        "Company",
        "Partner"
      ]
    },
    {
      "key": "companyPct",
      "label": "Company's share (%)",
      "type": "percent",
      "required": true,
      "default": "70"
    },
    {
      "key": "partnerPct",
      "label": "Partner's share (%)",
      "type": "percent",
      "required": true,
      "default": "30"
    },
    {
      "key": "deductions",
      "label": "Deducted before splitting",
      "type": "textarea",
      "default": "GST and other taxes\nPayment gateway charges\nRefunds and chargebacks"
    },
    {
      "key": "settlement",
      "label": "Settled",
      "type": "select",
      "options": [
        "monthly",
        "quarterly"
      ]
    },
    {
      "key": "minimumGuarantee",
      "label": "Minimum guarantee per period (optional)",
      "type": "money",
      "advanced": true
    },
    {
      "key": "termMonths",
      "label": "Term (months)",
      "type": "number",
      "default": "24"
    }
  ],
  "filingNote": "Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property."
}
---
REVENUE SHARE AGREEMENT

This Revenue Share Agreement is made on {{effectiveDate|date}} BETWEEN

{{> company-party}};

AND

{{> cp-party}} (the "**Partner**").

**1. ARRANGEMENT**
The parties shall share revenue arising from: {{arrangement}} (the "**Shared Revenue**").

**2. SPLIT**
2.1 Net Revenue shall be shared {{companyPct}}% to the Company and {{partnerPct}}% to the Partner.
2.2 "**Net Revenue**" means gross amounts actually received for the Shared Revenue less:
{{deductions|bullets}}
2.3 {{#if minimumGuarantee}}The {{collector}} guarantees the other party a minimum of {{minimumGuarantee|money}} per {{settlement}} period. Any shortfall shall be paid with the settlement.{{else}}There is no minimum guarantee.{{/if}}

**3. COLLECTION AND SETTLEMENT**
3.1 The {{collector}} shall collect all amounts from customers and hold the other party's share in trust until paid.
3.2 Within 10 days after each {{settlement|or:monthly}} period, the {{collector}} shall send a statement showing gross receipts, deductions, Net Revenue and each party's share, and pay the other party's share within 15 days of the statement, against a GST-compliant invoice from the receiving party.
3.3 Tax at source shall be deducted as applicable and certificates issued on time.

**4. RECORDS AND AUDIT**
Each party shall keep complete and accurate records relating to Shared Revenue for 8 years. Once a year, on 15 days' notice, the other party (or its chartered accountant) may inspect these records. If the audit shows an underpayment of more than 5%, the audited party shall pay the shortfall with interest at 12% per year and the reasonable cost of the audit.

**5. RESPONSIBILITIES**
Each party shall perform its role diligently, comply with applicable laws including consumer protection and data protection laws, and not make representations on behalf of the other.

**6. INTELLECTUAL PROPERTY**
Each party keeps its own intellectual property. Each grants the other a limited, non-exclusive licence to use its name and logo solely to perform this Agreement, following the owner's brand guidelines.

**7. CONFIDENTIALITY**
The terms of this Agreement and all revenue data are confidential.

**8. TERM AND TERMINATION**
This Agreement runs for {{termMonths|or:24}} months and renews for 12-month periods unless either party gives 60 days' notice. Either party may terminate immediately for material breach not cured within 30 days of notice, or if the other becomes insolvent. Revenue received after termination for sales made before termination continues to be shared.

**9. LIABILITY**
Neither party is liable for indirect or consequential loss. Each party's total liability is capped at the amounts paid or payable to it under this Agreement in the preceding 12 months, except for fraud, breach of confidentiality, or failure to pay amounts due.

**10. GENERAL**
{{> boilerplate}}

{{> company-sign}}

{{> cp-sign}}
