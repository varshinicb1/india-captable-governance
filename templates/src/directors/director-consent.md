---json
{
  "title": "Consent to act as director (DIR-2 content)",
  "summary": "The text of a proposed director's consent, to attach with DIR-12. Prepare it, then put it in the prescribed form.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · s.152(5) · Rule 8, Companies (Appointment and Qualification of Directors) Rules, 2014",
  "tags": ["dir-2", "consent", "director", "appointment"],
  "signing": "individual",
  "fields": [
    { "key": "director", "label": "Director", "type": "person", "required": true },
    { "key": "director_din", "label": "DIN", "required": true },
    { "key": "director_address", "label": "Residential address", "type": "textarea" },
    { "key": "director_email", "label": "Email" },
    { "key": "otherDirectorships", "label": "Other companies where they are a director (number)", "type": "number", "default": "0" }
  ]
}
---
Date: {{today|date}}

To,
The Board of Directors
{{company.name}}
{{company.address}}

**Subject: Consent to act as a director**

I, {{director}}, holding Director Identification Number {{director_din}}, residing at {{director_address|or:[address]}}, hereby give my consent to act as a director of {{company.name}} pursuant to Section 152(5) of the Companies Act, 2013, and certify that:

1. I am not disqualified from being appointed as a director under the Companies Act, 2013.
2. I am a director in {{otherDirectorships|or:0}} other companies, which is within the limit under Section 165.
3. My email address for receiving notices and communication is {{director_email|or:[email]}}.
4. I have attached my proof of identity and address as required.

______________________________
{{director}}
DIN: {{director_din}}

Note: the consent must be filed in Form DIR-2 with Form DIR-12 within 30 days of appointment.
