---json
{
  "title": "Adoption of new Articles of Association (special resolution)",
  "summary": "Members adopt new or amended Articles, for example after a funding round.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · s.14 · Form MGT-14 within 30 days",
  "tags": ["articles", "aoa", "special resolution", "mgt-14", "sha"],
  "signing": "shareholders",
  "fieldSets": ["generalMeeting"],
  "fields": [
    { "key": "reason", "label": "Why", "default": "to incorporate the rights agreed in the shareholders' agreement entered into with the investors" },
    { "key": "mode", "label": "Change", "type": "select", "options": ["Adopt a new set of Articles", "Amend specific articles"] },
    { "key": "changes", "label": "Articles being amended", "type": "textarea", "showIf": "mode=Amend specific articles" }]
}
---
{{> sh-head}}

**ITEM: ALTERATION OF ARTICLES OF ASSOCIATION — SPECIAL RESOLUTION**

"**RESOLVED THAT** pursuant to Section 14 and other applicable provisions of the Companies Act, 2013 and the rules made thereunder, {{#if mode == "Adopt a new set of Articles"}}the new set of Articles of Association, as placed before the meeting, be and is hereby approved and adopted as the Articles of Association of the Company in substitution for and to the exclusion of the existing Articles{{else}}the Articles of Association of the Company be and are hereby altered as follows:
{{changes|list}}{{/if}}, {{reason}}.

**RESOLVED FURTHER THAT** any director of the Company be and is hereby authorised to file Form MGT-14 with the Registrar of Companies within 30 days and do all acts necessary to give effect to this resolution."

{{> sh-foot}}
