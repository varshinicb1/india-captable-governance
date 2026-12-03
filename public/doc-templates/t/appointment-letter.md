---json
{"title":"Appointment letter (full terms)","summary":"The employment contract issued on joining, with the particulars the OSH Code requires, the salary structure as Annexure A, probation, hours, leave, notice, confidentiality and IP.","docCategory":"hr","law":"OSH Code 2020 s.6 · Code on Wages 2019 · IR Code 2020 · State Shops & Establishments Act · Indian Contract Act 1872 s.27","tags":["appointment","employment contract","employment agreement","salary structure"],"popular":true,"signing":"both","calc":"salary","isNot":"Not a substitute for your State's Shops and Establishments rules or your certified standing orders, which prevail where they give the employee more. It does not make a post-employment non-compete enforceable: under section 27 of the Contract Act a restraint after employment ends is void in India.","review":"Have a lawyer review it if you add a training bond, a garden-leave clause, or terms for 'workers' (non-managerial staff, and supervisors earning up to ₹18,000 a month), whose termination is regulated by the Industrial Relations Code. Check leave days against your State's Shops and Establishments Act.","unsettled":"The Labour Codes took effect on 21 Nov 2025 and the Central Rules on 8 May 2026, but many States are still notifying their rules, so leave, hours and the appointment-letter format can still change in your State. Whether unserved notice pay may be deducted from final wages is contested; it is safest to recover it only as agreed and shown in the full and final statement.","sources":["OSH Code 2020 s.6(1)(f), s.25–27, s.32","Code on Wages 2019 s.17, s.18","IR Code 2020 s.2(zr), s.70","Indian Contract Act 1872 s.27, s.74","Copyright Act 1957 s.17, s.18, s.19","Sexual Harassment of Women at Workplace Act 2013 s.19"],"fields":[{"key":"personName","label":"Employee's full name","required":true,"placeholder":"Ananya Rao"},{"key":"personAddress","label":"Employee's address","type":"textarea","advanced":true},{"key":"designation","label":"Designation","required":true,"placeholder":"Product Manager"},{"key":"department","label":"Team","placeholder":"Product","advanced":true},{"key":"ctc","label":"Annual CTC","type":"money","required":true,"default":"1200000"},{"key":"variablePct","label":"Of which variable pay (%)","type":"percent","default":"0","advanced":true,"help":"Paid only if earned under your variable pay policy; kept out of the monthly salary."},{"key":"location","label":"Work city","default":"=company.city","help":"Sets HRA at 50% of basic in Delhi, Mumbai, Kolkata, Chennai, Bengaluru, Hyderabad, Pune and Ahmedabad, 40% elsewhere."},{"key":"workState","label":"Work State","default":"=company.state","help":"For profession tax."},{"key":"pfMode","label":"Provident fund","type":"select","options":["PF on wage ceiling (₹25,000)","PF on full basic","Not covered / excluded employee"]},{"key":"esiCovered","label":"Company is registered under ESI","type":"toggle","default":"yes","advanced":true},{"key":"gratuityInCtc","label":"Show gratuity provision inside CTC","type":"toggle","default":"yes","advanced":true},{"key":"basicPct","label":"Basic as % of monthly gross","type":"percent","default":"50","advanced":true,"help":"Below 50% risks the Labour Codes' 50% wage rule."},{"key":"ltaAnnual","label":"Leave travel allowance per year","type":"money","advanced":true},{"key":"employerNpsPct","label":"Employer NPS (% of basic)","type":"percent","advanced":true,"help":"Tax-deductible up to 14% (new regime) or 10% (old)."},{"key":"statutoryBonus","label":"Pay statutory bonus monthly","type":"toggle","default":"no","advanced":true,"help":"For employees earning up to ₹21,000 a month in establishments with 20+ staff."},{"key":"taxRegime","label":"Income-tax regime the employee chose","type":"select","options":["New regime (default)","Old regime"],"advanced":true},{"key":"refNo","label":"Reference number","placeholder":"HR/APPT/2026-27/014","advanced":true},{"key":"employeeCode","label":"Employee code","advanced":true},{"key":"uan","label":"UAN (provident fund)","advanced":true},{"key":"esiNo","label":"ESI insurance number","advanced":true},{"key":"category","label":"Category","type":"select","options":["Managerial / administrative","Supervisory","Worker (skilled)","Worker (semi-skilled)","Worker (unskilled)"],"help":"Workers have extra protections under the IR Code (retrenchment notice and compensation, standing orders)."},{"key":"employmentType","label":"Type of employment","type":"select","options":["Permanent","Fixed-term"]},{"key":"fixedTermEnd","label":"Fixed term ends on","type":"date","showIf":"employmentType=Fixed-term"},{"key":"joiningDate","label":"Joined on","type":"date","required":true,"default":"today"},{"key":"probationMonths","label":"Probation (months)","type":"number","default":"3"},{"key":"noticeProbation","label":"Notice during probation (days)","type":"number","default":"15","advanced":true},{"key":"noticeConfirmed","label":"Notice after confirmation (days)","type":"number","default":"60"},{"key":"leaveDays","label":"Paid (earned) leave per year (days)","type":"number","default":"18","help":"At least the higher of your State's Shops and Establishments Act and the OSH Code (1 day for every 20 days worked)."},{"key":"casualSickDays","label":"Casual and sick leave per year (days)","type":"number","default":"12","advanced":true},{"key":"hours","label":"Working hours","default":"9 hours a day including a 1-hour break, 5 days a week (not more than 48 hours a week)","advanced":true},{"key":"trainingBond","label":"Add a training cost repayment clause","type":"toggle","default":"no","advanced":true},{"key":"trainingCost","label":"Actual training cost to be repaid (maximum)","type":"money","showIf":"trainingBond"},{"key":"trainingMonths","label":"Repayment applies if you leave within (months)","type":"number","default":"12","showIf":"trainingBond"},{"key":"nonSolicitMonths","label":"No-poaching period after exit (months)","type":"number","default":"12","advanced":true},{"key":"iccEmail","label":"Internal Committee (POSH) contact","placeholder":"icc@company.in","advanced":true}],"id":"appointment-letter","shelf":"people"}
---
{{#if refNo}}Ref: {{refNo}}
{{/if}}Date: {{today|date}}
Place: {{company.city}}

{{personName}}
{{#if employeeCode}}Employee code: {{employeeCode}}
{{/if}}{{personAddress}}

**Subject: Letter of appointment**

Dear {{personName}},

Further to our offer and your acceptance, we appoint you as **{{designation}}**{{#if department}} in the {{department}} team{{/if}} of {{company.name}} (the "Company") with effect from {{joiningDate|date}}, on the following terms.

**1. Particulars of employment.**
Name: {{personName}}
Designation: {{designation}}
Category: {{category}}
Type: {{employmentType}}{{#if employmentType == "Fixed-term"}}, ending on {{fixedTermEnd|date}}{{/if}}
Date of joining: {{joiningDate|date}}
Place of work: {{location}}
{{#if uan}}Provident fund UAN: {{uan}}
{{/if}}{{#if esiNo}}ESI insurance number: {{esiNo}}
{{/if}}
**2. Wages.** Your annual cost to company is {{salary.ctc}} ({{ctc|words}}), and your fixed gross salary is {{salary.grossMonthly}} a month, made up as set out in Annexure A. Wages are paid monthly by bank transfer, no later than the 7th of the following month, with a wage slip. Only deductions permitted by law are made: provident fund, ESI where applicable, profession tax, income tax, and others you authorise in writing. {{salary.pfLine}}{{#if salary.esiLine}} {{salary.esiLine}}{{/if}}{{#if salary.variable}} Variable pay of up to {{salary.variable}} a year is paid only to the extent earned under the variable pay policy in force.{{/if}} Remuneration is reviewed annually at the Company's discretion.

**3. Probation and confirmation.** {{#if employmentType == "Fixed-term"}}As a fixed-term employee you will receive the same hours, wages, allowances and benefits as a permanent employee doing the same or similar work, and gratuity after one year of service.{{else}}You will be on probation for {{probationMonths|or:3}} months. The Company may extend probation once, by up to 3 months, by telling you in writing before it ends, with reasons. You will be confirmed in writing on successful completion.{{/if}}

**4. Hours of work.** {{hours|or:As per Company policy}}, within the limits of the Occupational Safety, Health and Working Conditions Code, 2020 and the applicable Shops and Establishments Act. Overtime, where it applies to your category, is paid at twice the ordinary rate.

**5. Leave and holidays.** You are entitled to {{leaveDays|or:18}} days of earned leave a year (pro-rated in your first year), {{casualSickDays|or:12}} days of casual and sick leave, the national and festival holidays notified for your State, and any leave required by law, including maternity benefit of 26 weeks under the Code on Social Security, 2020. Unused earned leave is carried forward or encashed as the leave policy and law provide.

**6. Duties.** You will perform the duties of your role and other reasonable duties assigned to you, devote your full working time to the Company, and follow its policies, including the code of conduct, IT and data security policy, and the policy on prevention of sexual harassment.{{#if iccEmail}} The Internal Committee under the Sexual Harassment of Women at Workplace Act, 2013 can be reached at {{iccEmail}}.{{/if}}

**7. Other work.** You will not take up other employment, business or paid assignments, or become a director of another company, without the Company's prior written consent.

**8. Confidentiality.** During and after employment you will keep confidential all non-public information of the Company, its customers and partners, and use it only for your work. On leaving you will return all Company property and data.

**9. Intellectual property.** Work you create in the course of employment belongs to the Company as first owner under section 17 of the Copyright Act, 1957. To the extent any right does not vest automatically, you assign to the Company, worldwide and for the full term of protection, all rights in inventions, works, code and designs made in the course of employment or using Company resources, under sections 18 and 19 of that Act, and will sign any document needed to record this. You will also sign the Company's Confidentiality and Invention Assignment Agreement, which forms part of this letter.

**10. Personal data.** The Company processes your personal data for employment, payroll and statutory purposes under the Digital Personal Data Protection Act, 2023 and its employee privacy notice.

**11. Notice and termination.** During probation either side may end employment with {{noticeProbation|or:15}} days' written notice. After confirmation the notice period is {{noticeConfirmed|or:60}} days. The Company may pay gross salary in lieu of notice. If you leave without serving the notice, the Company may recover gross salary for the unserved days, shown in your full and final statement. The Company may dismiss you for proven misconduct after a fair inquiry. {{#if category == "Managerial / administrative"}}{{else}}If you are a 'worker' under the Industrial Relations Code, 2020, any retrenchment will follow the notice and compensation that Code requires.{{/if}}
{{#if trainingBond}}
**12. Training cost.** If the Company pays for external training or certification for you and you resign within {{trainingMonths|or:12}} months of completing it, you will repay the actual cost the Company paid, up to {{trainingCost|money}}, reduced in proportion to the months you served after the training. This is a genuine estimate of the Company's loss and not a penalty.
{{/if}}
**{{#if trainingBond}}13{{else}}12{{/if}}. No poaching.** For {{nonSolicitMonths|or:12}} months after leaving, you will not solicit any Company employee to leave, or solicit any customer you dealt with in your last year to move business away from the Company. Nothing in this letter stops you from working for anyone after you leave.

**{{#if trainingBond}}14{{else}}13{{/if}}. Full and final settlement.** Your final wages will be paid within two working days of your last working day, as the Code on Wages, 2019 requires, and other dues (gratuity within 30 days) as the law requires. A relieving letter and experience certificate will be issued on completion of handover. They will not be withheld to recover any amount.

**{{#if trainingBond}}15{{else}}14{{/if}}. Governing law.** This letter is governed by the laws of India and the courts at {{company.city}} have jurisdiction.

Please sign the duplicate copy as your acceptance.

Yours sincerely,

[[sign:{{signatory.name}}|{{signatory.title}}]]

Enclosure: Annexure A (salary structure)

**Acceptance**
I have read and understood these terms and accept them.

______________________________
{{personName}}
Date:

{{salary.annexure}}
