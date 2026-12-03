---json
{"title":"Loan agreement (director lends to company)","summary":"A director lends money to a private company, with the written declaration that keeps it out of 'deposits'.","docCategory":"legal","law":"Companies Act, 2013 · s.73, s.179 · Companies (Acceptance of Deposits) Rules, 2014, Rule 2(1)(c)(viii)","tags":["loan","director loan","borrowing","unsecured loan"],"signing":"both","filingNote":"Report the amount in the annual DPT-3 return and in the Board's report. Keep the director's declaration on file.","fields":[{"key":"effectiveDate","label":"Effective date","type":"date","default":"today","required":true},{"key":"disputeCity","label":"Courts and arbitration seat (city)","default":"=company.city","advanced":true},{"key":"lender","label":"Director lending the money","type":"person","roles":["director"],"required":true},{"key":"lender_address","label":"Director's address","type":"textarea","advanced":true},{"key":"amount","label":"Loan amount","type":"money","required":true,"default":"1000000"},{"key":"interest","label":"Interest (% per year, 0 for interest-free)","type":"percent","default":"0"},{"key":"repayBy","label":"Repay by","type":"date"},{"key":"boardDate","label":"Date of board approval","type":"date","default":"today","advanced":true}],"id":"loan-from-director","shelf":"agreements"}
---
LOAN AGREEMENT

This Loan Agreement is made on {{effectiveDate|date}} BETWEEN

**{{lender}}**, {{#if lender_din}}holding DIN {{lender_din}}, {{/if}}residing at {{lender_address|or:[address]}} (the "**Lender**");

AND

**{{company.name}}**, a {{#if company.entityType == "LLP"}}limited liability partnership registered under the Limited Liability Partnership Act, 2008 with LLPIN {{company.cin}}{{else}}company incorporated under the Companies Act, 2013 with CIN {{company.cin}}{{/if}}, having its registered office at {{company.address}} (the "**Company**", which expression shall include its successors and permitted assigns) (the "**Borrower**").

WHEREAS the Lender is a director of the Borrower and has agreed to lend money to the Borrower, and the Board of Directors of the Borrower approved this borrowing on {{boardDate|date}} under Section 179 of the Companies Act, 2013.

**1. Loan.** The Lender shall lend {{amount|money}} ({{amount|words}}) (the "**Loan**") to the Borrower by bank transfer to the Borrower's account. Cash shall not be used.

**2. Interest.** {{#if interest}}The Loan carries simple interest at {{interest}}% per year, payable annually, after deduction of tax at source as applicable.{{else}}The Loan is interest-free.{{/if}}

**3. Repayment.** The Borrower shall repay the Loan {{#if repayBy}}on or before {{repayBy|date}}{{else}}on demand by the Lender with 30 days' notice{{/if}}. The Borrower may prepay all or part of the Loan at any time without penalty.

**4. Source of funds declaration.** The Lender declares, as required by Rule 2(1)(c)(viii) of the Companies (Acceptance of Deposits) Rules, 2014, that the amount being lent is not out of funds acquired by borrowing or accepting loans or deposits from others. The Borrower shall disclose this loan in its Board's report.

**5. Unsecured.** The Loan is unsecured and ranks equally with the Borrower's other unsecured liabilities.

**6. Conversion.** The Loan shall not be converted into shares except by a separate agreement complying with the Companies Act, 2013.

**7. Governing law.** This Agreement is governed by the laws of India. The courts at {{disputeCity|or:the city of the Borrower's registered office}} have exclusive jurisdiction.

**Lender**

______________________________
{{lender}}

**Borrower**

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

DECLARATION BY THE LENDER
I, {{lender}}, director of {{company.name}}, declare that the sum of {{amount|money}} given by me as a loan to the company is not out of funds acquired by me by borrowing or accepting loans or deposits from others.

______________________________
{{lender}}
Date: {{effectiveDate|date}}
