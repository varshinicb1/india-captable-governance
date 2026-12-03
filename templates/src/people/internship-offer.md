---json
{
  "title": "Internship offer letter",
  "summary": "Offer an internship with stipend, duration, mentor and IP assignment.",
  "docCategory": "hr",
  "tags": ["intern", "internship", "stipend", "student"],
  "signing": "both",
  "fields": [
    { "key": "personName", "label": "Intern's name", "required": true },
    { "key": "college", "label": "College / university" },
    { "key": "role", "label": "Internship role", "required": true, "default": "Software Engineering Intern" },
    { "key": "stipend", "label": "Monthly stipend", "type": "money", "default": "25000" },
    { "key": "startDate", "label": "Start date", "type": "date", "required": true },
    { "key": "months", "label": "Duration (months)", "type": "number", "default": "6" },
    { "key": "mentor", "label": "Mentor", "type": "person" },
    { "key": "workMode", "label": "Work mode", "type": "select", "options": ["Office", "Hybrid", "Remote"] }
  ]
}
---
Date: {{today|date}}

{{personName}}{{#if college}}
{{college}}{{/if}}

**Subject: Internship offer**

Dear {{personName}},

We are pleased to offer you an internship at {{company.name}} as **{{role}}**, starting {{startDate|date}} for {{months|or:6}} months.

• Stipend: {{stipend|money}} per month, paid after deduction of tax as applicable.
• Work mode: {{workMode}}{{#if mentor}}
• Mentor: {{mentor}}{{/if}}

This internship is a learning engagement and is not an offer of employment. Either side may end it with 7 days' notice. You will receive an internship certificate on completion.

**Confidentiality and IP.** You must keep the Company's information confidential, during and after the internship. All work, code and material you create during the internship belongs to the Company, and you assign all intellectual property in it to the Company from creation.

Please sign below to accept.

{{> letter-sign}}

Accepted:
______________________________
{{personName}}
Date:
