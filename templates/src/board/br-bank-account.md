---json
{
  "title": "Opening a bank account",
  "summary": "Open a current account and name who can operate it, alone or jointly.",
  "docCategory": "cs",
  "law": "Companies Act, 2013 · s.179",
  "tags": ["bank", "current account", "signatories", "banking"],
  "signing": "board",
  "popular": true,
  "fieldSets": ["boardMeeting"],
  "fields": [
    { "key": "bank", "label": "Bank and branch", "required": true, "placeholder": "HDFC Bank, HSR Layout branch, Bengaluru" },
    { "key": "signers", "label": "Authorised signatories (name, designation)", "type": "textarea", "default": "=directors", "required": true },
    { "key": "mode", "label": "Operate", "type": "select", "options": ["singly", "jointly by any two", "singly up to a limit and jointly above it"] },
    { "key": "limit", "label": "Limit for single signature", "type": "money", "showIf": "mode=singly up to a limit and jointly above it" },
    { "key": "netBanking", "label": "Net banking administrator", "type": "person" }]
}
---
{{> board-head}}

**OPENING OF A CURRENT ACCOUNT WITH {{bank|upper}}**

"**RESOLVED THAT** a current account in the name of the Company be opened with {{bank}} (the "Bank"), and the Bank be and is hereby authorised to honour cheques, bills of exchange, promissory notes and other instruments, and electronic instructions, signed, drawn, accepted or made on behalf of the Company by the following persons {{mode}}{{#if limit}} (single signature up to {{limit|money}}){{/if}}:

{{signers|list}}

**RESOLVED FURTHER THAT** {{#if netBanking}}{{netBanking}} be appointed as the net banking administrator, and {{/if}}the above signatories be and are hereby authorised to sign the account opening forms, KYC documents and other papers required by the Bank.

**RESOLVED FURTHER THAT** a copy of this resolution certified by a director be furnished to the Bank, and the Bank be entitled to rely on it until it receives written notice of any change."

{{> board-foot}}
