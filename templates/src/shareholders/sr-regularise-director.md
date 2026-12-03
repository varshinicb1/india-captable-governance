---json
{
  "title": "Regularisation of an additional director (ordinary resolution)",
  "summary": "Members appoint an additional director as a regular director at the general meeting.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · ss.152, 160, 161 · Form DIR-12",
  "tags": ["director", "regularisation", "appointment", "agm"],
  "signing": "shareholders",
  "fieldSets": ["generalMeeting"],
  "fields": [
    { "key": "director", "label": "Director", "type": "person", "roles": ["director"], "required": true },
    { "key": "director_din", "label": "Their DIN", "required": true },
    { "key": "retireByRotation", "label": "Liable to retire by rotation", "type": "toggle", "default": "yes" }]
}
---
{{> sh-head}}

**ITEM: APPOINTMENT OF {{director|upper}} AS A DIRECTOR — ORDINARY RESOLUTION**

"**RESOLVED THAT** pursuant to Section 152 and other applicable provisions of the Companies Act, 2013 and the rules made thereunder, {{director}} (DIN: {{director_din}}), who was appointed as an Additional Director by the Board under Section 161 and who holds office up to the date of this meeting, and in respect of whom the Company has received the required consent and declarations, be and is hereby appointed as a Director of the Company{{#if retireByRotation}}, liable to retire by rotation{{else}}, not liable to retire by rotation{{/if}}.

**RESOLVED FURTHER THAT** any director of the Company be authorised to file Form DIR-12 with the Registrar of Companies and do all acts necessary."

{{> sh-foot}}
