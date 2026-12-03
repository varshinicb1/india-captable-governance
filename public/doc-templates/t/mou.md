---json
{"title":"Memorandum of Understanding (MoU)","summary":"Record what two parties intend to do together before a full contract. Non-binding except for confidentiality and exclusivity.","docCategory":"legal","law":"Indian Contract Act, 1872","tags":["mou","memorandum","collaboration","partnership","letter of intent"],"popular":true,"signing":"both","fields":[{"key":"cpName","label":"Other party's name","required":true,"placeholder":"Acme Technologies Private Limited"},{"key":"cpType","label":"They are a","type":"select","options":["Company","Individual","LLP","Partnership firm","Sole proprietorship"]},{"key":"cpAddress","label":"Their address","type":"textarea","required":true,"placeholder":"Registered office or residential address"},{"key":"cpId","label":"Their CIN / LLPIN / PAN","placeholder":"Optional","advanced":true},{"key":"cpSignatory","label":"Who signs for them","placeholder":"Name and designation","showIf":"cpType!=Individual"},{"key":"effectiveDate","label":"Effective date","type":"date","default":"today","required":true},{"key":"disputeCity","label":"Courts and arbitration seat (city)","default":"=company.city","advanced":true},{"key":"objective","label":"What you want to achieve together","type":"textarea","required":true,"placeholder":"jointly develop and market an AI-based compliance product for Indian SMEs"},{"key":"companyRole","label":"What your company will do","type":"textarea","required":true,"placeholder":"One line per item"},{"key":"cpRole","label":"What they will do","type":"textarea","required":true,"placeholder":"One line per item"},{"key":"commercials","label":"Money, revenue share or costs (if agreed)","type":"textarea","placeholder":"To be agreed in the definitive agreement"},{"key":"validityMonths","label":"MoU valid for (months)","type":"number","default":"6"},{"key":"exclusive","label":"Exclusive talks during the MoU","type":"toggle","default":"no"}],"filingNote":"Stamp duty: an agreement is chargeable under your State's Stamp Act (often a fixed amount for an 'agreement not otherwise provided for', more for leases, loans, guarantees and some service or commission agreements). Pay it before or at signing, usually by e-stamp; an unstamped agreement cannot be relied on in court until duty and a penalty are paid (Indian Stamp Act, 1899, s.35). E-signature: an Aadhaar eSign or digital signature is valid for this agreement under the IT Act, 2000 (s.3A, s.5), but not for documents in its First Schedule such as a power of attorney, a will, or a contract for sale of immovable property.","id":"mou","shelf":"agreements"}
---
MEMORANDUM OF UNDERSTANDING

This Memorandum of Understanding ("**MoU**") is entered into on {{effectiveDate|date}} BETWEEN

**{{company.name}}**, a {{#if company.entityType == "LLP"}}limited liability partnership registered under the Limited Liability Partnership Act, 2008 with LLPIN {{company.cin}}{{else}}company incorporated under the Companies Act, 2013 with CIN {{company.cin}}{{/if}}, having its registered office at {{company.address}} (the "**Company**", which expression shall include its successors and permitted assigns);

AND

**{{cpName}}**, {{#if cpType == "Individual"}}an individual residing at {{cpAddress}}{{#if cpId}} (PAN: {{cpId}}){{/if}}{{else}}{{#if cpType == "Company"}}a company incorporated under the laws of India{{/if}}{{#if cpType == "LLP"}}a limited liability partnership registered in India{{/if}}{{#if cpType == "Partnership firm"}}a partnership firm{{/if}}{{#if cpType == "Sole proprietorship"}}a sole proprietorship{{/if}}{{#if cpId}} ({{cpId}}){{/if}} having its principal place of business at {{cpAddress}}{{/if}}.

**1. OBJECTIVE**
The parties intend to work together to {{objective}} (the "**Project**").

**2. ROLES**
The Company will:
{{companyRole|list}}

{{cpName}} will:
{{cpRole|list}}

**3. COMMERCIAL UNDERSTANDING**
{{commercials|or:The commercial terms will be agreed in the definitive agreement.}}

**4. DEFINITIVE AGREEMENT**
The parties will negotiate in good faith to sign a definitive agreement covering the Project within the term of this MoU.

**5. NATURE OF THIS MOU**
This MoU records the parties' present intentions and is not legally binding, except clauses 5 to 9{{#if exclusive}} and 10{{/if}}, which are binding. No party is liable to the other for not entering into a definitive agreement.

**6. COSTS**
Each party bears its own costs in connection with this MoU and the Project unless agreed otherwise in writing.

**7. CONFIDENTIALITY**
Each party shall keep confidential the terms of this MoU and all non-public information received from the other, and use it only for the Project, for two years from the date of this MoU.

**8. INTELLECTUAL PROPERTY**
Each party retains its existing intellectual property. Ownership of anything created under the Project will be set out in the definitive agreement.

**9. TERM AND GOVERNING LAW**
This MoU lasts {{validityMonths|or:6}} months from its date unless replaced by a definitive agreement or ended by either party on 15 days' written notice. It is governed by the laws of India, and the courts at {{disputeCity|or:the city of the Company's registered office}} have exclusive jurisdiction.
{{#if exclusive}}
**10. EXCLUSIVITY**
During the term of this MoU, neither party shall negotiate with any third party for a project substantially similar to the Project.
{{/if}}

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

{{#if cpType == "Individual"}}**{{cpName}}**

______________________________
Signature{{else}}For and on behalf of **{{cpName}}**

______________________________
Name and designation: {{cpSignatory|or:Authorised signatory}}{{/if}}
