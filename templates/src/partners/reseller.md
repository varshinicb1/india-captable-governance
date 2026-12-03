---json
{
  "title": "Reseller / distributor agreement",
  "summary": "A partner buys from you and resells to their customers at their own margin.",
  "docCategory": "legal",
  "law": "Indian Contract Act, 1872 · Competition Act, 2002 · CGST Act, 2017",
  "tags": [
    "reseller",
    "distributor",
    "channel partner",
    "dealer",
    "var"
  ],
  "signing": "both",
  "fieldSets": [
    "counterparty",
    "agreementTerms"
  ],
  "fields": [
    {
      "key": "products",
      "label": "Products they can resell",
      "type": "textarea",
      "required": true
    },
    {
      "key": "territory",
      "label": "Territory",
      "default": "India"
    },
    {
      "key": "discountPct",
      "label": "Their discount off list price (%)",
      "type": "percent",
      "default": "20"
    },
    {
      "key": "target",
      "label": "Annual purchase target (optional)",
      "type": "money",
      "advanced": true
    },
    {
      "key": "exclusive",
      "label": "Exclusive in the territory",
      "type": "toggle",
      "default": "no"
    },
    {
      "key": "termMonths",
      "label": "Term (months)",
      "type": "number",
      "default": "12"
    }
  ],
  "filingNote": "Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property."
}
---
RESELLER AGREEMENT

This Agreement is made on {{effectiveDate|date}} BETWEEN

{{> company-party}};

AND

{{> cp-party}} (the "**Reseller**").

**1. Appointment.** The Company appoints the Reseller as its {{#if exclusive}}exclusive{{else}}non-exclusive{{/if}} reseller of the following (the "**Products**") in {{territory|or:India}}:
{{products|list}}

**2. Buying and pricing.** The Reseller buys Products from the Company at the Company's list price less {{discountPct}}%, plus GST. The Reseller is free to set its own resale prices. Payment is due within 30 days of invoice.
{{#if target}}
**3. Target.** The Reseller shall use best efforts to buy at least {{target|money}} of Products each year. If it does not, the Company may make the appointment non-exclusive or terminate on 30 days' notice.
{{else}}
**3. Efforts.** The Reseller shall use reasonable efforts to market the Products.
{{/if}}
**4. Customer terms.** For software or online services, the Reseller shall ensure each end customer accepts the Company's end-user terms before use. The Reseller gives no warranty on the Company's behalf beyond the Company's published warranty.

**5. Brand.** The Company grants the Reseller a non-exclusive licence to use its trade marks solely to market the Products, following its brand guidelines. All goodwill belongs to the Company.

**6. Compliance.** Each party complies with applicable laws, including the Competition Act, 2002, anti-bribery laws and the Digital Personal Data Protection Act, 2023.

**7. Confidentiality.** Pricing, customer data and the terms of this Agreement are confidential.

**8. Term and termination.** {{termMonths|or:12}} months, renewing yearly unless either party gives 60 days' notice. Either party may terminate for material breach not cured in 30 days. On termination the Reseller stops marketing the Products, but existing customer subscriptions continue on the Company's terms.

**9. Liability.** Neither party is liable for indirect loss. Liability is capped at the amounts paid in the previous 12 months, except for fraud and confidentiality breaches.

**10. GENERAL**
{{> boilerplate}}

{{> company-sign}}

{{> cp-sign}}
