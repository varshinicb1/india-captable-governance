---json
{
  "title": "Term sheet (equity investment)",
  "summary": "Non-binding term sheet for a seed or Series A round: valuation, board seat, investor rights, ESOP pool.",
  "docCategory": "legal",
  "law": "Companies Act, 2013 (ss.42, 62) · FEMA (Non-debt Instruments) Rules, 2019",
  "tags": ["term sheet", "fundraise", "seed", "series a", "investment", "sha", "ssha", "ccps"],
  "popular": true,
  "signing": "both",
  "fields": [
    { "key": "investor", "label": "Lead investor", "required": true },
    { "key": "investorResident", "label": "Investor is", "type": "select", "options": ["Indian resident", "Foreign (non-resident)"] },
    { "key": "amount", "label": "Investment amount", "type": "money", "required": true, "default": "50000000" },
    { "key": "preMoney", "label": "Pre-money valuation (fully diluted)", "type": "money", "required": true, "default": "250000000" },
    { "key": "instrument", "label": "Instrument", "type": "select", "options": ["Compulsorily Convertible Preference Shares (CCPS)", "Equity shares", "Compulsorily Convertible Debentures (CCD)"] },
    { "key": "esopPool", "label": "ESOP pool after the round (% fully diluted)", "type": "percent", "default": "10" },
    { "key": "boardSeat", "label": "Investor gets a board seat", "type": "toggle", "default": "yes" },
    { "key": "liquidationPref", "label": "Liquidation preference", "type": "select", "options": ["1x non-participating", "1x participating", "None"] },
    { "key": "antiDilution", "label": "Anti-dilution", "type": "select", "options": ["Broad-based weighted average", "None", "Full ratchet"] },
    { "key": "exclusivityDays", "label": "Exclusivity (days)", "type": "number", "default": "45" },
    { "key": "date", "label": "Date", "type": "date", "default": "today" }
  ]
}
---
TERM SHEET
Proposed investment in {{company.name}}

Date: {{date|date}}

This term sheet summarises the main terms of the proposed investment. Except for the sections marked "Binding", it is not legally binding and creates no obligation to invest. Binding obligations will arise only on signing definitive agreements.

**Company:** {{company.name}} (CIN {{company.cin}}), {{company.address}}

**Investor:** {{investor}} ({{investorResident}})

**Amount:** {{amount|money}} ({{amount|words}})

**Instrument:** {{instrument}}{{#if instrument == "Compulsorily Convertible Preference Shares (CCPS)"}}, each convertible into one equity share (subject to adjustment) at the investor's option or mandatorily before the period permitted by law or a qualified IPO{{/if}}.

**Valuation:** Pre-money {{preMoney|money}} on a fully diluted basis, including an ESOP pool of {{esopPool}}% of the post-money capital created before closing. The issue price will be not less than the fair value determined by a registered valuer{{#if investorResident == "Foreign (non-resident)"}} and the pricing guidelines under the FEMA (Non-debt Instruments) Rules, 2019{{/if}}.

**Use of proceeds:** Product development, hiring, sales and marketing, and working capital, as per the business plan.

**Board:** {{#if boardSeat}}The Board will have up to [5] directors, including one nominee of the Investor. Quorum requires the Investor nominee (subject to an adjourned-meeting exception).{{else}}The Investor will have the right to appoint one observer to the Board.{{/if}}

**Reserved matters:** Certain actions need the Investor's prior consent, including changes to the charter documents, new share issues, related party transactions, change of business, winding up, and borrowing or capex beyond the approved budget.

**Liquidation preference:** {{liquidationPref}}{{#if liquidationPref != "None"}}: on a liquidation or sale, the Investor receives the higher of its investment amount and its pro-rata share of proceeds{{#if liquidationPref == "1x participating"}}, plus participation pro-rata in the remaining proceeds{{/if}}{{/if}}.

**Anti-dilution:** {{antiDilution}}, subject to customary exceptions (ESOPs, approved issues).

**Pre-emptive rights:** The Investor may participate pro-rata in future issues.

**Transfers:** Right of first refusal and tag-along in favour of the Investor on any transfer by the founders. Founders' shares will vest over 4 years with credit for time served.

**Information rights:** Monthly MIS, quarterly management accounts, annual audited accounts and annual budget.

**Exit:** The Company and founders will use best efforts to provide an exit through a qualified IPO or strategic sale within [6] years.

**Conditions:** Satisfactory due diligence, definitive agreements (share subscription agreement and shareholders' agreement), amended Articles, Board and shareholder approvals (including a special resolution under Section 42/62), and valuation report{{#if investorResident == "Foreign (non-resident)"}}, and compliance with FEMA reporting (Form FC-GPR) after allotment{{/if}}.

**Costs:** Each party bears its own costs. The Company will reimburse the Investor's legal and diligence costs up to an agreed cap on closing.

**Exclusivity (Binding):** For {{exclusivityDays|or:45}} days from signing, the Company and founders will not solicit or negotiate any other equity financing.

**Confidentiality (Binding):** The existence and terms of this term sheet are confidential.

**Governing law (Binding):** Laws of India; courts at {{company.city|or:the Company's registered office}}.

{{> company-sign}}

For {{investor}}

______________________________
Authorised signatory
