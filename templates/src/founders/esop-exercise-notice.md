---json
{
  "title": "ESOP exercise notice",
  "summary": "An employee tells the company they want to exercise vested options and pay the exercise price.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 s.62(1)(b)",
  "tags": ["esop", "exercise", "options"],
  "signing": "individual",
  "fields": [
    { "key": "grantee", "label": "Option holder", "type": "person", "required": true },
    { "key": "planName", "label": "Plan name", "default": "ESOP Plan 2026" },
    { "key": "grantDate", "label": "Grant date", "type": "date" },
    { "key": "options", "label": "Options being exercised", "type": "number", "required": true },
    { "key": "exercisePrice", "label": "Exercise price per option", "type": "money", "required": true },
    { "key": "paymentRef", "label": "Payment reference (UTR)", "placeholder": "Bank transfer reference" },
    { "key": "date", "label": "Date", "type": "date", "default": "today" }
  ]
}
---
Date: {{date|date}}

To,
The Board of Directors
{{company.name}}
{{company.address}}

**Subject: Notice of exercise of stock options under the {{planName}}**

Dear Sirs / Madams,

I, {{grantee}}, hereby give notice that I wish to exercise **{{options|num}}** vested stock options granted to me{{#if grantDate}} on {{grantDate|date}}{{/if}} under the {{planName}}, at an exercise price of {{exercisePrice|money}} per option.

I have paid the aggregate exercise price by bank transfer to the Company's account{{#if paymentRef}} (reference {{paymentRef}}){{/if}}, and I will pay or allow the deduction of tax on the perquisite as required by law.

I request the Company to allot the corresponding equity shares to me and credit them to my demat account below. I agree to be bound by the Articles of Association and any shareholders' agreement applicable to shareholders.

Demat account (DP ID / Client ID): ______________________________

Yours faithfully,

______________________________
{{grantee}}
