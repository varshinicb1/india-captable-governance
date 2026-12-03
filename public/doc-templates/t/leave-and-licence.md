---json
{"title":"Office leave and licence agreement","summary":"Rent office space for up to 11 months (or longer). Covers licence fee, deposit, lock-in and escalation.","docCategory":"legal","law":"Indian Easements Act, 1882 · State stamp and registration laws","tags":["lease","rent","office","licence","premises"],"signing":"both","filingNote":"Most States require stamp duty, and Maharashtra requires registration of every leave and licence agreement. Check your State's rules before signing. Where registration is compulsory (as in Maharashtra), both parties must sign before the sub-registrar (biometric e-registration is available there); an e-signature alone is not enough.","fields":[{"key":"effectiveDate","label":"Effective date","type":"date","default":"today","required":true},{"key":"disputeCity","label":"Courts and arbitration seat (city)","default":"=company.city","advanced":true},{"key":"licensorName","label":"Owner's name","required":true},{"key":"licensorAddress","label":"Owner's address","type":"textarea","required":true},{"key":"premises","label":"Premises address and description","type":"textarea","required":true,"placeholder":"Unit 402, 4th floor, ... admeasuring 1,200 sq ft carpet area"},{"key":"months","label":"Licence period (months)","type":"number","default":"11"},{"key":"fee","label":"Monthly licence fee","type":"money","required":true},{"key":"deposit","label":"Security deposit","type":"money","required":true},{"key":"lockIn","label":"Lock-in (months)","type":"number","default":"6"},{"key":"escalation","label":"Yearly increase (%)","type":"percent","default":"5"},{"key":"startDate","label":"Licence starts","type":"date","default":"today"},{"key":"maintenanceBy","label":"Society maintenance paid by","type":"select","options":["Licensor","Licensee"],"advanced":true},{"key":"purpose","label":"Use","default":"office use of the Licensee","advanced":true}],"id":"leave-and-licence","shelf":"agreements"}
---
LEAVE AND LICENCE AGREEMENT

This Leave and Licence Agreement is made on {{effectiveDate|date}} BETWEEN

**{{licensorName}}**, residing at {{licensorAddress}} (the "**Licensor**");

AND

**{{company.name}}**, a {{#if company.entityType == "LLP"}}limited liability partnership registered under the Limited Liability Partnership Act, 2008 with LLPIN {{company.cin}}{{else}}company incorporated under the Companies Act, 2013 with CIN {{company.cin}}{{/if}}, having its registered office at {{company.address}} (the "**Company**", which expression shall include its successors and permitted assigns) (the "**Licensee**").

WHEREAS the Licensor is the lawful owner of the premises described below and has agreed to permit the Licensee to use them on leave and licence basis on the following terms.

**1. Premises.** {{premises}} (the "**Premises**"), together with the fittings listed in the annexure.

**2. Period.** {{months|or:11}} months starting {{startDate|date}}. This is a licence under the Indian Easements Act, 1882. No tenancy, lease or other interest in the Premises is created in favour of the Licensee.

**3. Licence fee.** {{fee|money}} ({{fee|words}}) per month, payable in advance by the 7th of each month, plus GST if applicable. The Licensee may deduct tax at source as required by law. The fee increases by {{escalation|or:5}}% on each anniversary on renewal.

**4. Security deposit.** {{deposit|money}} ({{deposit|words}}), interest-free, refundable within 7 days of the Licensee vacating and handing over the Premises, after deducting any unpaid dues and the cost of damage beyond normal wear and tear.

**5. Lock-in.** Neither party may end this Agreement during the first {{lockIn|or:6}} months except for breach. After the lock-in, either party may terminate on one month's written notice.

**6. Use.** The Licensee shall use the Premises only for {{purpose|or:office use}}, comply with society rules, and not sublicense without consent. The Licensee may register its office address at the Premises with government authorities, and the Licensor shall provide a no-objection certificate and utility bill for this purpose.

**7. Charges.** Electricity and internet are payable by the Licensee as per actual use. Property tax and major structural repairs are the Licensor's responsibility. Society maintenance charges are payable by the {{maintenanceBy|lower}}.

**8. Access.** The Licensor may inspect the Premises at reasonable times on 24 hours' notice.

**9. Handover.** On expiry or termination the Licensee shall hand over vacant and peaceful possession in the condition received, subject to normal wear and tear.

**10. Stamp duty and registration.** Stamp duty and registration charges shall be shared equally unless the State law requires otherwise.

**11. Governing law.** Laws of India; courts where the Premises are located have jurisdiction.

**Licensor**

______________________________
{{licensorName}}

**Licensee**

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

**Witnesses**

1. ______________________________  Name and address: ______________________________

2. ______________________________  Name and address: ______________________________
