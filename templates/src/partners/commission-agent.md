---json
{
  "title": "Commission-based sales agent (independent)",
  "summary": "An independent person or firm sells for you and earns only commission. Not an employee.",
  "docCategory": "legal",
  "law": "Indian Contract Act, 1872 (agency, ss.182-238) · CGST Act, 2017",
  "tags": [
    "commission",
    "sales agent",
    "independent",
    "freelance sales",
    "agency"
  ],
  "popular": true,
  "signing": "both",
  "fieldSets": [
    "counterparty",
    "agreementTerms"
  ],
  "fields": [
    {
      "key": "cpType",
      "default": "Individual"
    },
    {
      "key": "products",
      "label": "What they will sell",
      "type": "textarea",
      "required": true
    },
    {
      "key": "territory",
      "label": "Territory / customer segment",
      "default": "India"
    },
    {
      "key": "commissionPct",
      "label": "Commission (% of net revenue collected)",
      "type": "percent",
      "required": true,
      "default": "10"
    },
    {
      "key": "recurring",
      "label": "Commission on renewals",
      "type": "select",
      "options": [
        "First year only",
        "For as long as the customer pays",
        "None (first invoice only)"
      ]
    },
    {
      "key": "exclusive",
      "label": "Exclusive in the territory",
      "type": "toggle",
      "default": "no"
    },
    {
      "key": "monthlyRetainer",
      "label": "Fixed monthly retainer (optional)",
      "type": "money",
      "advanced": true
    },
    {
      "key": "tailMonths",
      "label": "Commission after exit on deals they brought (months)",
      "type": "number",
      "default": "3",
      "advanced": true
    },
    {
      "key": "noticeDays",
      "label": "Notice to end (days)",
      "type": "number",
      "default": "30",
      "advanced": true
    }
  ],
  "filingNote": "Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property."
}
---
COMMISSION SALES AGENT AGREEMENT

This Agreement is made on {{effectiveDate|date}} BETWEEN

{{> company-party}};

AND

{{> cp-party}} (the "**Agent**").

**1. APPOINTMENT**
The Company appoints the Agent, on a {{#if exclusive}}exclusive{{else}}non-exclusive{{/if}} basis, to promote and solicit orders for the following products and services (the "**Products**") in {{territory|or:India}} (the "**Territory**"):
{{products|list}}
The Agent accepts the appointment on these terms.

**2. INDEPENDENT CONTRACTOR**
The Agent is an independent contractor, not an employee, partner or general agent of the Company. The Agent controls its own hours, methods and expenses, and is not entitled to salary, provident fund, gratuity, bonus, leave or any other employee benefit. The Agent is responsible for its own taxes, GST registration (where required) and statutory compliance.

**3. AUTHORITY**
The Agent may solicit orders but has no authority to accept orders, quote prices other than the Company's published prices, give discounts, make representations or bind the Company in any way. All orders are subject to the Company's written acceptance.

**4. COMMISSION**
4.1 The Agent earns commission of {{commissionPct}}% of Net Revenue actually collected by the Company from Qualified Customers.
4.2 "**Net Revenue**" means amounts received, excluding GST and other taxes, refunds, credits, chargebacks and third-party pass-through costs.
4.3 A "**Qualified Customer**" is a customer in the Territory first introduced by the Agent, registered by the Agent in the Company's CRM (or by email) before contract, and not already in active discussion with the Company in the preceding 6 months.
4.4 Renewals: {{#if recurring == "First year only"}}commission is paid on Net Revenue received in the first 12 months of each Qualified Customer's contract.{{/if}}{{#if recurring == "For as long as the customer pays"}}commission is paid on Net Revenue received from each Qualified Customer for as long as this Agreement is in force.{{/if}}{{#if recurring == "None (first invoice only)"}}commission is paid only on the first invoice paid by each Qualified Customer.{{/if}}
4.5 Commission is calculated monthly and paid by the 15th of the following month against the Agent's invoice (with GST if the Agent is registered), after deduction of tax at source as applicable.
4.6 If revenue is refunded or credited, the related commission is deducted from future payments.
{{#if monthlyRetainer}}4.7 In addition, the Company shall pay a fixed retainer of {{monthlyRetainer|money}} per month, which is not adjusted against commission.
{{/if}}
**5. AGENT'S DUTIES**
The Agent shall: (a) act in good faith and represent the Products accurately using only Company-approved materials; (b) comply with all laws, including anti-bribery laws and the Consumer Protection Act, 2019; (c) not make any payment or offer anything of value to obtain business improperly; (d) not represent competing products in the Territory without written consent; and (e) report pipeline activity monthly.

**6. CONFIDENTIALITY AND DATA**
The Agent shall keep confidential all non-public information of the Company, including prices, customers and leads, and comply with the Digital Personal Data Protection Act, 2023 when handling personal data. Customer lists and leads belong to the Company.

**7. TERM AND TERMINATION**
This Agreement starts on the Effective Date and continues until terminated. Either party may terminate on {{noticeDays|or:30}} days' written notice, or immediately for material breach, fraud or misconduct. After termination, the Agent will receive commission on Net Revenue collected within {{tailMonths|or:3}} months from Qualified Customers whose contracts were signed before termination. No other compensation is payable on termination.

**8. INDEMNITY**
The Agent shall indemnify the Company against losses arising from the Agent's breach, misrepresentation or violation of law.

**9. GENERAL**
{{> boilerplate}}

{{> company-sign}}

{{> cp-sign}}
