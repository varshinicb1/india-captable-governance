---json
{
  "title": "Approval of a related party transaction",
  "summary": "Approve a contract with a director's relative or related firm, with the interested director abstaining.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · s.188 · s.184 disclosure · Form MBP-4 register",
  "tags": ["related party", "rpt", "s.188", "conflict"],
  "signing": "board",
  "fieldSets": ["boardMeeting"],
  "fields": [
    { "key": "party", "label": "Related party", "required": true },
    { "key": "relationship", "label": "How they are related", "required": true, "placeholder": "a firm in which Mr. X, Director, is a partner" },
    { "key": "nature", "label": "Nature of transaction", "required": true, "placeholder": "lease of office premises" },
    { "key": "value", "label": "Value", "type": "money", "required": true },
    { "key": "duration", "label": "Duration", "default": "12 months" },
    { "key": "interested", "label": "Interested director(s)", "type": "person", "roles": ["director"] },
    { "key": "armsLength", "label": "On arm's length terms in the ordinary course of business", "type": "toggle", "default": "yes" }]
}
---
{{> board-head}}

**APPROVAL OF RELATED PARTY TRANSACTION WITH {{party|upper}}**

"**RESOLVED THAT** pursuant to Section 188 of the Companies Act, 2013 read with the Companies (Meetings of Board and its Powers) Rules, 2014, the Board approves the Company entering into a transaction for {{nature}} with {{party}}, being {{relationship}}, for a value of up to {{value|money}} over {{duration}}, on the terms placed before the Board{{#if armsLength}}, which the Board finds to be on an arm's length basis and in the ordinary course of business{{/if}}.

**RESOLVED FURTHER THAT** the particulars of the contract be entered in the register in Form MBP-4, and any director (other than the interested director) be authorised to sign the agreement and do all acts necessary."
{{#if interested}}
{{interested}}, being interested, disclosed their interest under Section 184 and did not participate in the discussion or vote on this item.
{{/if}}
Note: if the transaction exceeds the thresholds in Rule 15(3) and is not at arm's length in the ordinary course of business, prior approval of the members by ordinary resolution is also required.

{{> board-foot}}
