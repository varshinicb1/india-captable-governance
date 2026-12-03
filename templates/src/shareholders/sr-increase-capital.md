---json
{
  "title": "Increase in authorised capital (ordinary resolution)",
  "summary": "Members approve increasing the authorised share capital and altering the MoA capital clause.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · ss.13, 61, 64 · Form SH-7 within 30 days",
  "tags": ["authorised capital", "sh-7", "ordinary resolution", "share capital"],
  "signing": "shareholders",
  "fieldSets": ["generalMeeting"],
  "fields": [
    { "key": "fromCapital", "label": "Current authorised capital", "type": "money", "required": true },
    { "key": "toCapital", "label": "New authorised capital", "type": "money", "required": true },
    { "key": "breakup", "label": "Divided into", "type": "textarea", "required": true, "default": "equity shares of ₹10 each" }]
}
---
{{> sh-head}}

**ITEM: INCREASE IN AUTHORISED SHARE CAPITAL — ORDINARY RESOLUTION**

"**RESOLVED THAT** pursuant to Sections 13, 61 and 64 and other applicable provisions of the Companies Act, 2013 and the rules made thereunder, the authorised share capital of the Company be and is hereby increased from {{fromCapital|money}} to {{toCapital|money}} ({{toCapital|words}}), divided into {{breakup}}.

**RESOLVED FURTHER THAT** Clause V of the Memorandum of Association of the Company be substituted with the following:
'V. The Authorised Share Capital of the Company is {{toCapital|money}} ({{toCapital|words}}) divided into {{breakup}}.'

**RESOLVED FURTHER THAT** any director of the Company be and is hereby authorised to file Form SH-7 with the Registrar of Companies, pay the fees and stamp duty, and do all acts necessary to give effect to this resolution."

{{> sh-foot}}
