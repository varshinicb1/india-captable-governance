---json
{"title":"Termination letter","summary":"End employment with notice or pay in lieu, and set out the exit and settlement steps.","docCategory":"hr","law":"Appointment letter terms · applicable labour codes","tags":["termination","exit","layoff","separation","dismissal"],"signing":"company","fields":[{"key":"personName","label":"Employee's full name","required":true,"placeholder":"Ananya Rao"},{"key":"personAddress","label":"Employee's address","type":"textarea","advanced":true},{"key":"designation","label":"Designation","required":true,"placeholder":"Product Manager"},{"key":"department","label":"Team","placeholder":"Product","advanced":true},{"key":"reason","label":"Basis","type":"select","options":["Termination with notice under the appointment letter","Termination after disciplinary inquiry","Termination during probation","Redundancy of the role"]},{"key":"lastDay","label":"Last working day","type":"date","required":true,"default":"today"},{"key":"payInLieu","label":"Pay salary in lieu of notice","type":"toggle","default":"yes"},{"key":"noticeDays","label":"Notice period (days)","type":"number","default":"60","showIf":"payInLieu"},{"key":"inquiryRef","label":"Inquiry report reference / date","showIf":"reason=Termination after disciplinary inquiry"}],"id":"termination-letter","shelf":"people"}
---
Date: {{today|date}}

**STRICTLY CONFIDENTIAL**

{{personName}}
{{designation}}

**Subject: Termination of employment**

Dear {{personName}},

{{#if reason == "Termination after disciplinary inquiry"}}Further to the show cause notice issued to you, your reply, and the findings of the inquiry ({{inquiryRef|or:report on file}}), the Company has decided to terminate your employment.{{/if}}{{#if reason == "Termination with notice under the appointment letter"}}This is to inform you that the Company has decided to terminate your employment in accordance with the notice clause of your appointment letter.{{/if}}{{#if reason == "Termination during probation"}}We regret to inform you that you have not met the requirements of the role during your probation period. Accordingly, the Company has decided to end your employment in accordance with your appointment letter.{{/if}}{{#if reason == "Redundancy of the role"}}Owing to a restructuring of the business, your role has become redundant, and the Company has decided to terminate your employment. We have considered alternative roles and regret that none is suitable.{{/if}}

Your last working day will be {{lastDay|date}}.{{#if payInLieu}} You will be paid salary for {{noticeDays|or:60}} days in lieu of notice.{{/if}}

Your full and final settlement, including salary up to the last working day, encashment of leave as per policy, gratuity (if eligible) and any other dues payable under law{{#if reason == "Redundancy of the role"}}, including any retrenchment compensation required by law{{/if}}, will be paid within the time required by law, after adjustment of amounts owed to the Company.

Please return all Company property and data by your last working day. Your confidentiality and intellectual property obligations continue after your employment ends.

Yours sincerely,

[[sign:{{signatory.name}}|{{signatory.title}}]]
