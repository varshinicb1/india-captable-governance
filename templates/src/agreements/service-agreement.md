---json
{
  "title": "Service agreement (for your clients)",
  "summary": "You provide services to a client: scope, fees, GST, payment terms, IP, liability cap.",
  "docCategory": "legal",
  "law": "Indian Contract Act, 1872 · CGST Act, 2017",
  "tags": [
    "msa",
    "client",
    "services",
    "customer",
    "sow"
  ],
  "popular": true,
  "signing": "both",
  "fieldSets": [
    "counterparty",
    "agreementTerms"
  ],
  "fields": [
    {
      "key": "services",
      "label": "Services you'll provide",
      "type": "textarea",
      "required": true,
      "placeholder": "One line per service"
    },
    {
      "key": "fee",
      "label": "Fee",
      "type": "money",
      "required": true,
      "default": "100000"
    },
    {
      "key": "feeBasis",
      "label": "Fee is",
      "type": "select",
      "options": [
        "per month",
        "fixed for the project",
        "per milestone",
        "per hour"
      ]
    },
    {
      "key": "paymentDays",
      "label": "Client pays within (days of invoice)",
      "type": "number",
      "default": "15"
    },
    {
      "key": "ipOwner",
      "label": "Who owns the deliverables",
      "type": "select",
      "options": [
        "Client, on full payment",
        "Company (client gets a licence)"
      ]
    },
    {
      "key": "termMonths",
      "label": "Term (months)",
      "type": "number",
      "default": "12"
    },
    {
      "key": "noticeDays",
      "label": "Either side can end it with (days' notice)",
      "type": "number",
      "default": "30",
      "advanced": true
    },
    {
      "key": "lateInterest",
      "label": "Interest on late payment (% per year)",
      "type": "percent",
      "default": "18",
      "advanced": true
    }
  ],
  "filingNote": "Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property."
}
---
SERVICE AGREEMENT

This Service Agreement is made on {{effectiveDate|date}} BETWEEN

{{> company-party}} (the "**Service Provider**");

AND

{{> cp-party}} (the "**Client**").

**1. SERVICES**
The Service Provider shall provide the following services (the "**Services**"):
{{services|list}}
Any change to the Services must be agreed in writing, including any change to fees and timelines.

**2. FEES AND PAYMENT**
2.1 The Client shall pay {{fee|money}} ({{fee|words}}) {{feeBasis}}, plus GST at the applicable rate.
2.2 The Service Provider will issue a GST-compliant tax invoice. The Client shall pay within {{paymentDays|or:15}} days of the invoice date.
2.3 The Client may deduct tax at source as required by the Income-tax law and shall issue the TDS certificate within the statutory time.
2.4 Undisputed amounts paid late carry interest at {{lateInterest|or:18}}% per year. The Service Provider may suspend the Services if any amount is overdue by more than 30 days, after 7 days' written notice.

**3. CLIENT RESPONSIBILITIES**
The Client shall provide timely access, information and approvals reasonably required. Delays caused by the Client extend the timelines accordingly.

**4. INTELLECTUAL PROPERTY**
{{#if ipOwner == "Client, on full payment"}}On receipt of full payment, all rights in the deliverables created specifically for the Client vest in the Client. The Service Provider retains its pre-existing materials, tools and know-how, and grants the Client a non-exclusive, perpetual licence to use any of them embedded in the deliverables.{{else}}The Service Provider owns all intellectual property in the deliverables. On payment, the Client receives a non-exclusive, non-transferable licence to use the deliverables for its internal business during the term.{{/if}}

**5. CONFIDENTIALITY AND DATA**
Each party shall keep the other's confidential information secret and use it only for this Agreement. Where the Service Provider processes personal data for the Client, it acts on the Client's instructions and complies with the Digital Personal Data Protection Act, 2023.

**6. WARRANTIES**
The Service Provider shall perform the Services with reasonable skill and care in line with industry practice. All other warranties are excluded to the extent permitted by law.

**7. LIMITATION OF LIABILITY**
Neither party is liable for indirect or consequential loss or loss of profit. Each party's total liability under this Agreement is capped at the fees paid or payable in the 12 months before the claim. These limits do not apply to breach of confidentiality, fraud or amounts due for payment.

**8. TERM AND TERMINATION**
This Agreement runs for {{termMonths|or:12}} months from the Effective Date and renews for like periods unless either party gives notice. Either party may terminate on {{noticeDays|or:30}} days' written notice, or immediately if the other commits a material breach not cured within 15 days of notice. The Client shall pay for Services performed up to termination.

**9. NON-SOLICITATION**
During the term and for 12 months after, the Client shall not directly hire the Service Provider's personnel who worked on the Services without prior written consent.

**10. FORCE MAJEURE**
Neither party is liable for delay caused by events beyond its reasonable control, including natural disasters, epidemics, war, government action and widespread network outages, provided it notifies the other promptly.

**11. GENERAL**
{{> boilerplate}}

{{> company-sign}}

{{> cp-sign}}
