---json
{
  "title": "Vendor / supplier agreement",
  "summary": "You buy goods or services from a vendor: scope, price, delivery, warranties, GST input credit.",
  "docCategory": "legal",
  "law": "Indian Contract Act, 1872 · Sale of Goods Act, 1930 · CGST Act, 2017",
  "tags": [
    "vendor",
    "supplier",
    "purchase",
    "procurement"
  ],
  "signing": "both",
  "fieldSets": [
    "counterparty",
    "agreementTerms"
  ],
  "fields": [
    {
      "key": "supply",
      "label": "What they will supply",
      "type": "textarea",
      "required": true
    },
    {
      "key": "price",
      "label": "Price",
      "type": "money",
      "required": true
    },
    {
      "key": "priceBasis",
      "label": "Price is",
      "type": "select",
      "options": [
        "per month",
        "per order",
        "fixed",
        "per unit"
      ]
    },
    {
      "key": "paymentDays",
      "label": "You pay within (days of invoice)",
      "type": "number",
      "default": "30"
    },
    {
      "key": "warrantyMonths",
      "label": "Warranty (months)",
      "type": "number",
      "default": "12"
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
VENDOR AGREEMENT

This Vendor Agreement is made on {{effectiveDate|date}} BETWEEN

{{> company-party}} (the "**Buyer**");

AND

{{> cp-party}} (the "**Vendor**").

**1. Supply.** The Vendor shall supply the following (the "**Deliverables**") as per purchase orders issued by the Company from time to time:
{{supply|list}}

**2. Price.** The price is {{price|money}} ({{price|words}}) {{priceBasis}}, exclusive of GST. Prices are fixed for the term unless agreed in writing.

**3. Invoicing and GST.** The Vendor shall issue GST-compliant tax invoices, file its GST returns on time and correctly report the Company's GSTIN so that the Company can claim input tax credit. If credit is denied because of the Vendor's default, the Vendor shall reimburse the tax, interest and penalty.

**4. Payment.** The Company shall pay undisputed invoices within {{paymentDays|or:30}} days of receipt, after deducting tax at source as applicable. If the Vendor is a micro or small enterprise registered on Udyam, the Company will pay within the time required by the MSMED Act, 2006.

**5. Delivery and acceptance.** The Vendor shall deliver on the agreed dates. The Company may reject Deliverables that do not meet the agreed specifications within 15 days of delivery. Repeated delays allow the Company to buy elsewhere at the Vendor's cost.

**6. Warranties.** The Vendor warrants that the Deliverables will be of merchantable quality, fit for purpose, free from defects for {{warrantyMonths|or:12}} months, and will not infringe any third party's rights. The Vendor shall comply with all applicable labour, tax and environmental laws.

**7. Indemnity.** The Vendor shall indemnify the Company against claims arising from defective Deliverables, infringement, or breach of law by the Vendor or its personnel.

**8. Confidentiality.** The Vendor shall keep confidential all information received from the Company.

**9. Term and termination.** This Agreement runs for {{termMonths|or:12}} months. The Company may terminate on 30 days' notice, or immediately for material breach.

**10. GENERAL**
{{> boilerplate}}

{{> company-sign}}

{{> cp-sign}}
