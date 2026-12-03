---json
{
  "title": "Privacy notice (website and app)",
  "summary": "A plain-language privacy notice for customers, written for the Digital Personal Data Protection Act, 2023.",
  "docCategory": "legal",
  "law": "Digital Personal Data Protection Act, 2023 · DPDP Rules, 2025 · IT Act, 2000",
  "tags": ["privacy", "dpdp", "privacy policy", "data protection", "website"],
  "popular": true,
  "signing": "company",
  "fields": [
    { "key": "product", "label": "Product / website name", "default": "=company.name" },
    { "key": "data", "label": "Personal data you collect", "type": "textarea", "default": "Name, email address and phone number\nCompany details and billing information\nUsage data and device information\nInformation you upload to the service" },
    { "key": "purposes", "label": "Why you use it", "type": "textarea", "default": "To provide and improve the service\nTo process payments and send invoices\nTo provide customer support\nTo meet legal obligations" },
    { "key": "processors", "label": "Service providers you share it with", "type": "textarea", "default": "Cloud hosting providers\nPayment processors\nEmail and support tools" },
    { "key": "grievanceOfficer", "label": "Grievance officer", "type": "person", "default": "=signatory.name" },
    { "key": "grievanceEmail", "label": "Grievance email", "default": "=company.email" },
    { "key": "retention", "label": "How long you keep data", "default": "for as long as your account is active and for up to 8 years afterwards where required by tax and company law" },
    { "key": "updated", "label": "Last updated", "type": "date", "default": "today" }
  ]
}
---
**PRIVACY NOTICE**

Last updated: {{updated|date}}

This notice explains how {{company.name}} ("we", "us") collects and uses your personal data when you use {{product}}. We act as the "Data Fiduciary" under the Digital Personal Data Protection Act, 2023 (the "DPDP Act").

**1. What we collect**
{{data|bullets}}

**2. Why we use it**
We process your personal data, with your consent or for other lawful uses permitted by the DPDP Act, only for these purposes:
{{purposes|bullets}}

**3. Consent**
Where we rely on consent, we will ask for it clearly, for a specific purpose. You may withdraw consent at any time by writing to {{grievanceEmail}}. Withdrawal does not affect processing done before it.

**4. Sharing**
We share personal data only with service providers who process it on our behalf under contract and security obligations:
{{processors|bullets}}
We may also disclose data where required by law. We do not sell personal data.

**5. Transfers outside India**
Our service providers may process data outside India, except in countries restricted by the Government of India under the DPDP Act.

**6. Security**
We use reasonable security safeguards, including encryption in transit, access controls and logging, to protect personal data. If a personal data breach occurs, we will inform you and the Data Protection Board of India as required by law.

**7. Retention**
We keep personal data {{retention}}, and then delete it.

**8. Your rights**
You have the right to access a summary of your personal data, correct or update it, have it erased (subject to legal retention), nominate another person to exercise your rights in case of death or incapacity, and to grievance redressal. We do not knowingly process data of children (under 18) without verifiable parental consent.

**9. Grievances**
Contact our Grievance Officer: {{grievanceOfficer}}, {{company.name}}, {{company.address}}, email {{grievanceEmail}}. We will respond within the time required by law. If you are not satisfied, you may complain to the Data Protection Board of India.

**10. Changes**
We will post any change to this notice here and, for material changes, tell you in advance.
