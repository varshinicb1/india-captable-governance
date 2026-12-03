---json
{
  "title": "Approval of share transfer",
  "summary": "Approve a transfer of shares between shareholders and update the register of members.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · s.56 · Articles of Association",
  "tags": [
    "share transfer",
    "sh-4",
    "secondary",
    "transfer"
  ],
  "signing": "board",
  "fieldSets": [
    "boardMeeting"
  ],
  "fields": [
    {
      "key": "transferor",
      "label": "Transferor",
      "required": true
    },
    {
      "key": "transferee",
      "label": "Transferee",
      "required": true
    },
    {
      "key": "shares",
      "label": "Number of shares",
      "type": "number",
      "required": true
    },
    {
      "key": "consideration",
      "label": "Total consideration",
      "type": "money"
    },
    {
      "key": "certNo",
      "label": "Share certificate no. / distinctive numbers",
      "advanced": true
    }
  ],
  "filingNote": "Stamp duty on a transfer of shares in physical form is 0.015% of the consideration (Indian Stamp Act, 1899, as amended from 1 July 2020), paid to the State, usually by e-stamp affixed to Form SH-4. The executed SH-4 must reach the Company within 60 days of execution, and the Company must issue the new or endorsed certificate within one month of receiving it (s.56(4)(c)). A transfer between a resident and a non-resident needs Form FC-TRS on the FIRMS portal within 60 days and pricing under the FEMA (Non-debt Instruments) Rules. A transfer below fair market value can be taxed in the buyer's hands. Shares of a private company that is not a small company must be in demat form before transfer (Rule 9B).",
  "review": "Check the Articles for pre-emption or board-approval rights before registering. A secondary sale involving foreign investors needs a CA's valuation certificate."
}
---
{{> board-head}}

**APPROVAL OF TRANSFER OF SHARES**

"**RESOLVED THAT** pursuant to Section 56 of the Companies Act, 2013 and the Articles of Association of the Company, and on receipt of a duly stamped and executed instrument of transfer in Form SH-4 (or the depository instruction, for shares held in demat form), the transfer of {{shares|num}} equity shares{{#if certNo}} ({{certNo}}){{/if}} from {{transferor}} to {{transferee}}{{#if consideration}} for a consideration of {{consideration|money}}{{/if}} be and is hereby approved and registered.

**RESOLVED FURTHER THAT** the name of {{transferee}} be entered in the register of members, the share certificate be endorsed accordingly, and any director be authorised to do all acts necessary. The Board notes that any applicable pre-emption, right of first refusal or shareholder consent requirements have been complied with."

{{> board-foot}}
