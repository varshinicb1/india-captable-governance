---json
{"title":"Shareholder consent to short notice","summary":"A shareholder agrees to hold a general meeting on less than 21 days' notice.","docCategory":"cs","law":"Companies Act, 2013 · s.101(1) proviso","tags":["short notice","consent","egm","agm"],"signing":"individual","fields":[{"key":"meetingType","label":"Meeting","type":"select","options":["Extra-ordinary General Meeting","Annual General Meeting"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM"},{"key":"meetingPlace","label":"Venue","default":"=company.address"},{"key":"member","label":"Shareholder","required":true},{"key":"shares","label":"Shares held","type":"number"}],"id":"short-notice-consent","shelf":"meetings"}
---
Date: {{today|date}}

To,
The Board of Directors
{{company.name}}
{{company.address}}

**Subject: Consent to hold the {{meetingType}} at shorter notice**

I/We, {{member}}{{#if shares}}, holding {{shares|num}} shares of the Company{{/if}}, hereby give consent under the proviso to Section 101(1) of the Companies Act, 2013 to hold the {{meetingType}} of the Company on {{meetingDate|date}} at {{meetingTime}} at {{meetingPlace}}, at a notice shorter than 21 clear days.

______________________________
{{member}}
