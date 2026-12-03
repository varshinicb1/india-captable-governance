---json
{
  "title": "Board resolution (write your own)",
  "summary": "Any board resolution in the standard certified-true-copy format. Type the operative text; the rest is filled in.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · s.179",
  "tags": ["board resolution", "custom", "general"],
  "signing": "board",
  "popular": true,
  "fieldSets": ["boardMeeting"],
  "fields": [
    { "key": "subject", "label": "Subject", "required": true, "placeholder": "Approval of annual budget for FY 2026-27" },
    { "key": "preamble", "label": "Background (optional)", "type": "textarea" },
    { "key": "resolution", "label": "Resolution text", "type": "textarea", "required": true, "placeholder": "the annual budget for FY 2026-27 as placed before the Board be and is hereby approved" },
    { "key": "authorise", "label": "Authorise someone to act on it", "type": "person", "roles": ["director", "company-secretary"] }]
}
---
{{> board-head}}

**{{subject|upper}}**
{{#if preamble}}
{{preamble}}
{{/if}}
"**RESOLVED THAT** {{resolution}}.
{{#if authorise}}
**RESOLVED FURTHER THAT** {{authorise}}{{#if authorise_title}}, {{authorise_title}}{{/if}}, be and is hereby authorised to sign all documents and do all acts, deeds and things necessary to give effect to this resolution."{{else}}"{{/if}}

{{> board-foot}}
