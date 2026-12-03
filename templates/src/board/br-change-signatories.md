---json
{
  "title": "Change of bank signatories",
  "summary": "Add or remove people who can operate the company's bank account.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · s.179",
  "tags": ["bank", "signatories", "change", "mandate"],
  "signing": "board",
  "fieldSets": ["boardMeeting"],
  "fields": [
    { "key": "bank", "label": "Bank, branch and account number", "required": true },
    { "key": "remove", "label": "Remove (one per line)", "type": "textarea" },
    { "key": "add", "label": "Add (name, designation)", "type": "textarea" },
    { "key": "mode", "label": "Operate", "type": "select", "options": ["singly", "jointly by any two"] }]
}
---
{{> board-head}}

**CHANGE IN AUTHORISED SIGNATORIES OF THE BANK ACCOUNT WITH {{bank|upper}}**

"**RESOLVED THAT** in partial modification of earlier resolutions, the operating instructions for the Company's account with {{bank}} be changed as follows:
{{#if remove}}
The following persons shall cease to be authorised signatories with immediate effect:
{{remove|list}}
{{/if}}{{#if add}}
The following persons be added as authorised signatories:
{{add|list}}
{{/if}}
The account shall be operated {{mode}} by the authorised signatories.

**RESOLVED FURTHER THAT** a certified copy of this resolution be sent to the bank, and any director be authorised to sign the forms required to give effect to it."

{{> board-foot}}
