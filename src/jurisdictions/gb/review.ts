/**
 * Items a UK solicitor or accountant must sign off before the pack can move from "beta" to "full". The app must not
 * show any of these as settled law. `area` lets the UI attach the flag to the right screen.
 */
export interface ReviewItem {
  id: string;
  area: "filing-agent" | "registers" | "emi" | "seis-eis" | "stamp-duty" | "privacy" | "vat" | "buyback" | "allotment" | "growth-shares" | "scotland" | "northern-ireland" | "esign" | "employment" | "payroll" | "penalties" | "validators";
  question: string;
  reviewer: "solicitor" | "accountant" | "either";
}

export const REVIEW_ITEMS: ReviewItem[] = [
  { id: "agent-filing", area: "filing-agent", reviewer: "solicitor", question: "Can M L Dynamic Solutions act as a Companies House filing agent now and after presenter ID verification / ACSP-only agents (no earlier than Nov 2027)? Until confirmed, say 'filing-ready forms', never 'we file for you'." },
  { id: "registers-after-eccta", area: "registers", reviewer: "solicitor", question: "Confirm the record set after 18 Nov 2025: register of members is the only statutory register export; directors, secretaries and PSCs are internal records. Confirm the renumbered notification sections and 14-day periods for officer changes." },
  { id: "charges-records", area: "registers", reviewer: "solicitor", question: "Confirm what a company must keep for charges created after 6 April 2013 (s.859P copies) and the 21-day registration period (s.859A)." },
  { id: "emi-rules", area: "emi", reviewer: "accountant", question: "Confirm the 6 July notification rule, 15-year exercise window and how existing options are amended, the NI goods/electricity carve-out, the £250,000 per-employee rule including CSOP, working-time evidence now the employee signature is not required, and the disqualifying-event list." },
  { id: "emi-qualitative", area: "emi", reviewer: "accountant", question: "Independence, qualifying trade, UK permanent establishment and material-interest tests are not automated; confirm the questions the app should ask." },
  { id: "seis-eis-rules", area: "seis-eis", reviewer: "accountant", question: "Confirm the share-rights blockers, the ASA checks against VCM33025, knowledge-intensive company limits (employees, age), SEIS having no sunset and EIS/VCT running to 6 April 2035, and that CLN conversion shares do not qualify." },
  { id: "stamp-duty", area: "stamp-duty", reviewer: "accountant", question: "Confirm rounding, the certificate 1 'series of transactions' test, market-value rules for connected-company transfers, SDRT on off-market private deals, and stamping SH03 on buybacks." },
  { id: "uk-data-transfers", area: "privacy", reviewer: "solicitor", question: "Lawful basis for UK personal data processed in India and by US sub-processors (IDTA or UK Addendum plus transfer risk assessment), need for a UK Art.27 representative, ICO fee position, and Data (Use and Access) Act 2025 changes in force." },
  { id: "vat-on-subscriptions", area: "vat", reviewer: "accountant", question: "VAT on Stakethread subscriptions: B2B reverse charge, B2C registration from the first pound, and whether a merchant of record removes the need to register." },
  { id: "buyback", area: "buyback", reviewer: "solicitor", question: "Private company buyback approvals (s.694, s.693A), out-of-capital procedure, de minimis cash allowance and deferred payment for employee-scheme buybacks." },
  { id: "allotment", area: "allotment", reviewer: "solicitor", question: "s.551 authority contents and 5-year limit, s.561 offer period, s.554 two-month registration, which ordinary resolutions must be filed, and whether SH01's 'one month' uses the corresponding-date rule the pack applies." },
  { id: "growth-shares", area: "growth-shares", reviewer: "accountant", question: "Growth share valuation approach, s.431 election timing (14 days) and wording, hurdle mechanics in articles." },
  { id: "scotland", area: "scotland", reviewer: "solicitor", question: "Scottish companies: execution (s.48, Requirements of Writing (Scotland) Act 1995), advanced/qualified e-signatures for formal documents, share transfer practice." },
  { id: "northern-ireland", area: "northern-ireland", reviewer: "solicitor", question: "NI companies: employment templates under NI law, auto-enrolment under NI legislation, XI VAT prefix." },
  { id: "esign", area: "esign", reviewer: "solicitor", question: "In-app e-sign for written resolutions, stock transfer forms, option agreements and shareholders' agreements; deeds need an in-person witness flow." },
  { id: "employment-templates", area: "employment", reviewer: "solicitor", question: "Written statement, contract and offer letter against ERA 1996 s.1 and Employment Rights Act 2025 changes (unfair dismissal 6 months from 1 Jan 2027, NDAs, harassment, fire-and-rehire, flexible working)." },
  { id: "payroll-calendar", area: "payroll", reviewer: "accountant", question: "P60 31 May, P11D 6 July, Class 1A 22 July, payrolling from 6 April 2027, auto-enrolment declaration of compliance and contribution minimums." },
  { id: "first-year-ct-periods", area: "penalties", reviewer: "accountant", question: "First-year corporation tax: the pack splits a period of account over 12 months into two accounting periods and assumes trading starts at incorporation." },
  { id: "validators", area: "validators", reviewer: "either", question: "Company number prefixes (R0), VAT check digits, PAYE / Accounts Office reference formats, NI number exclusions, postcode edge cases (BFPO, overseas territories)." },
];
