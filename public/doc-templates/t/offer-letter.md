---json
{"title":"Offer letter","summary":"Offer a job with the full salary structure attached as Annexure A, built from the CTC with current PF, ESI, gratuity, profession tax and income-tax rules. The appointment letter follows on joining.","docCategory":"hr","law":"OSH Code 2020 s.6 · Code on Wages 2019 · Code on Social Security 2020 · Indian Contract Act 1872","tags":["offer","hiring","job offer","ctc","salary structure","annexure"],"popular":true,"signing":"company","calc":"salary","isNot":"This is an offer, not the appointment letter. Under the OSH Code every employee must also get an appointment letter on joining. The take-home figure is an estimate: actual income-tax depends on the employee's declarations and other income.","review":"Have a CA check the salary structure if you pay less than 50% of gross as basic, pay statutory bonus, or employ people in Tamil Nadu or Kerala (profession tax is set by the local body). Stock options need an ESOP plan approved by special resolution before any grant.","unsettled":"The Labour Codes (in force 21 Nov 2025) count HRA, conveyance and employer PF above 50% of pay as wages. Whether a 'special allowance' is wages, and whether the PF wage changes, is not yet settled. The PF wage ceiling rose to ₹25,000 on 17 Sep 2026.","sources":["OSH Code 2020 s.6(1)(f)","Code on Wages 2019 s.2(y)","EPF Scheme para 26A; PIB 2314111 (₹25,000 ceiling)","ESI S.O. 6339(E)","Income-tax Act 2025 s.392, s.202","Companies (Share Capital and Debentures) Rules 2014 r.12"],"fields":[{"key":"personName","label":"Employee's full name","required":true,"placeholder":"Ananya Rao"},{"key":"personAddress","label":"Employee's address","type":"textarea","advanced":true},{"key":"designation","label":"Designation","required":true,"placeholder":"Product Manager"},{"key":"department","label":"Team","placeholder":"Product","advanced":true},{"key":"ctc","label":"Annual CTC","type":"money","required":true,"default":"1200000"},{"key":"variablePct","label":"Of which variable pay (%)","type":"percent","default":"0","advanced":true,"help":"Paid only if earned under your variable pay policy; kept out of the monthly salary."},{"key":"location","label":"Work city","default":"=company.city","help":"Sets HRA at 50% of basic in Delhi, Mumbai, Kolkata, Chennai, Bengaluru, Hyderabad, Pune and Ahmedabad, 40% elsewhere."},{"key":"workState","label":"Work State","default":"=company.state","help":"For profession tax."},{"key":"pfMode","label":"Provident fund","type":"select","options":["PF on wage ceiling (₹25,000)","PF on full basic","Not covered / excluded employee"]},{"key":"esiCovered","label":"Company is registered under ESI","type":"toggle","default":"yes","advanced":true},{"key":"gratuityInCtc","label":"Show gratuity provision inside CTC","type":"toggle","default":"yes","advanced":true},{"key":"basicPct","label":"Basic as % of monthly gross","type":"percent","default":"50","advanced":true,"help":"Below 50% risks the Labour Codes' 50% wage rule."},{"key":"ltaAnnual","label":"Leave travel allowance per year","type":"money","advanced":true},{"key":"employerNpsPct","label":"Employer NPS (% of basic)","type":"percent","advanced":true,"help":"Tax-deductible up to 14% (new regime) or 10% (old)."},{"key":"statutoryBonus","label":"Pay statutory bonus monthly","type":"toggle","default":"no","advanced":true,"help":"For employees earning up to ₹21,000 a month in establishments with 20+ staff."},{"key":"taxRegime","label":"Income-tax regime the employee chose","type":"select","options":["New regime (default)","Old regime"],"advanced":true},{"key":"refNo","label":"Reference number","placeholder":"HR/OFFER/2026-27/014","advanced":true},{"key":"joiningDate","label":"Joining date","type":"date","required":true},{"key":"workMode","label":"Work mode","type":"select","options":["Office","Hybrid","Remote"]},{"key":"employmentType","label":"Type of employment","type":"select","options":["Permanent","Fixed-term"]},{"key":"fixedTermEnd","label":"Fixed term ends on","type":"date","showIf":"employmentType=Fixed-term"},{"key":"reportsTo","label":"Reports to","type":"person"},{"key":"esop","label":"Stock options offered (number)","type":"number","default":"0"},{"key":"esopVesting","label":"Vesting schedule","default":"over four years, 25% after one year and the rest in equal quarterly instalments","showIf":"esop","help":"Options cannot vest earlier than one year from grant (Rule 12(6)(a))."},{"key":"acceptBy","label":"Accept by","type":"date"},{"key":"probationMonths","label":"Probation (months)","type":"number","default":"3","advanced":true}],"id":"offer-letter","shelf":"people"}
---
{{#if refNo}}Ref: {{refNo}}
{{/if}}Date: {{today|date}}
Place: {{company.city}}

{{personName}}
{{personAddress}}

**Subject: Offer of employment as {{designation}}**

Dear {{personName}},

We are pleased to offer you the position of **{{designation}}**{{#if department}} in our {{department}} team{{/if}} at {{company.name}} (the "Company"), on the terms below.

**1. Cost to company.** Your annual cost to company (CTC) is **{{salary.ctc}}** ({{ctc|words}}){{#if salary.variable}}, which includes a target variable pay of {{salary.variable}} paid only to the extent earned under the Company's variable pay policy{{/if}}. Your fixed gross salary is {{salary.grossMonthly}} a month. The component-wise structure, the employer contributions included in CTC and the estimated deductions are set out in **Annexure A**.

**2. Statutory benefits.** {{salary.pfLine}}{{#if salary.esiLine}} {{salary.esiLine}}{{/if}} Gratuity is payable as required by law. Income tax is deducted at source under section 392 of the Income-tax Act, 2025 on the regime you choose.

**3. Joining.** Your joining date is {{joiningDate|date}}. You will work from {{location}} ({{workMode|lower}}){{#if reportsTo}} and report to {{reportsTo}}{{#if reportsTo_title}}, {{reportsTo_title}}{{/if}}{{/if}}.

**4. Type of employment.** {{#if employmentType == "Fixed-term"}}This is fixed-term employment ending on {{fixedTermEnd|date}}. As a fixed-term employee you will get the same hours, wages, allowances and benefits as a permanent employee doing the same work, and gratuity after one year of service, as required by the Industrial Relations Code, 2020 (s.2(o)) and the Code on Social Security, 2020 (s.53).{{else}}This is permanent employment, subject to a probation of {{probationMonths|or:3}} months.{{/if}}
{{#if esop}}
**5. Stock options.** Subject to approval by the Board (or its compensation committee) under the Company's Employee Stock Option Plan approved by the shareholders by special resolution, you will be granted {{esop|num}} options, vesting {{esopVesting}}. The exercise price, vesting, exercise period and what happens if you leave will be set out in your grant letter and the plan, which prevail over this summary. Options carry no shareholder rights until exercised and shares are allotted. On exercise, the difference between the fair market value and the exercise price is taxed as a perquisite.
{{/if}}
**Conditions.** This offer depends on: satisfactory verification of your identity, education and past employment, which you consent to by accepting (your data will be processed only for this purpose under the Digital Personal Data Protection Act, 2023); the documents you give us being genuine; and your not being bound by any obligation that prevents you from joining. On joining you will be asked to sign the Company's Confidentiality and Invention Assignment Agreement.

Your appointment letter, covering duties, hours, leave, notice period and policies, will be issued on joining and will govern your employment.

Please sign and return a copy{{#if acceptBy}} by {{acceptBy|date}}{{/if}} to accept. {{#if acceptBy}}This offer lapses if not accepted by then, and{{else}}The Company{{/if}} may withdraw it at any time before you join if a condition above is not met.

Yours sincerely,

[[sign:{{signatory.name}}|{{signatory.title}}]]

Enclosure: Annexure A (salary structure)

**Acceptance**
I accept this offer and will join on {{joiningDate|date}}.

______________________________
{{personName}}
Date:

{{salary.annexure}}
