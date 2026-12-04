/**
 * Legal, tax and privacy points behind the Canada pack, and where each one stands.
 *
 * - "confirmed": checked against the statute or regulator text on `checkedOn`; the pack encodes what the text says.
 * - "not-applicable": the pack does not compute or ship this (no template, no calculation), so it makes no claim.
 * - "watch": the law is not settled (a bill or budget proposal); the pack must not treat it as law.
 * - "open": needs a Canadian lawyer, CPA or privacy adviser's judgment; outputs touching it carry a verify note.
 *
 * The pack stays tier "beta" (no named reviewer) until a Canadian professional signs it off: confirming the text
 * of a statute is not the same as a lawyer applying it to a client. Keep ids stable.
 */
export interface ReviewItem {
  id: string;
  reviewer: "lawyer" | "cpa" | "privacy";
  topic: string;
  status: "confirmed" | "not-applicable" | "watch" | "open";
  finding: string;
  checkedOn: string;
}

const C = "2026-12-04";

export const REVIEW_ITEMS: ReviewItem[] = [
  {
    id: "provincial-annual-returns",
    reviewer: "lawyer",
    topic: "Provincial annual return deadlines and fees.",
    status: "open",
    finding:
      "Ontario confirmed: the annual return is due with the T2 return (O. Reg. 400/21 s.3(3)) and CBCA corporations are exempt (s.11(2)). BC confirmed: two months after the anniversary, $43.39. Quebec window confirmed (May 15 to Nov 15); fee not published in English. Alberta: the registry publishes no fixed deadline beyond a reminder one month before the anniversary, so it stays open.",
    checkedOn: C,
  },
  {
    id: "45-106f1-fees",
    reviewer: "lawyer",
    topic: "Form 45-106F1 filing fee and where the family, friends and business associates exemption applies.",
    status: "open",
    finding:
      "Ontario confirmed: $350 per report, late fee $100 a day up to $5,000 a year (OSC Rule 13-502, consolidation current to 2025-03-03). BC confirmed: greater of $200 or 0.03% of BC proceeds (B.C. Reg. 196/97, current to 2026-11-17). Other provinces' fees and whether s.2.5 applies in Ontario were not confirmed from a primary text, so the pack does not state them.",
    checkedOn: C,
  },
  {
    id: "templates",
    reviewer: "lawyer",
    topic: "SAFE, convertible note, option plan and certificate legend templates.",
    status: "not-applicable",
    finding: "The pack ships no Canadian templates (templates.set is null), so the app shows none. Needs a lawyer before any Canadian template is added.",
    checkedOn: C,
  },
  {
    id: "esign-certificates",
    reviewer: "lawyer",
    topic: "E-signed share certificates and electronic records.",
    status: "open",
    finding:
      "Confirmed: CBCA s.252.7 accepts electronic signatures that are unique to the person and identify them (not statutory declarations or affidavits), unless the by-laws or articles say otherwise (s.252.4). But the regulations exclude documents under ss.48-81 (which include security certificates) from that Part (CBCR s.6). A certificate may carry a printed or mechanically reproduced signature (s.49(4)). Whether a purely electronic certificate is a valid certificate is a legal judgment, so it stays open.",
    checkedOn: C,
  },
  {
    id: "isc-public-preview",
    reviewer: "lawyer",
    topic: "ISC test and what Corporations Canada publishes.",
    status: "confirmed",
    finding:
      "CBCA s.2.1: 25% or more of votes or of all shares by fair market value, held as registered holder, beneficial owner or with control or direction, or influence resulting in control in fact; joint holdings count. Public fields per Corporations Canada: name, dates, description of control, address for service.",
    checkedOn: C,
  },
  {
    id: "bill-96",
    reviewer: "lawyer",
    topic: "Charter of the French language for a SaaS sold in Quebec.",
    status: "confirmed",
    finding:
      "s.55: a contract of adhesion (our Terms) must be drawn up in French; the customer can be bound by the English version only after the French version was given and they expressly chose English. s.52.1: software must be available in French unless no French version exists. s.41: Quebec employers' job offers, written employment contracts and employment documents must be in French. Charter text updated to 2026-10-15. Action for us: French Terms and UI before selling in Quebec.",
    checkedOn: C,
  },
  {
    id: "employment-templates",
    reviewer: "lawyer",
    topic: "Employment agreement templates.",
    status: "not-applicable",
    finding: "No employment templates ship in this pack. Ontario non-compete ban (ESA s.67.2) and Quebec s.41 are noted for the template library owners.",
    checkedOn: C,
  },
  {
    id: "product-wording",
    reviewer: "lawyer",
    topic: "Whether the product may promise 'compliance'.",
    status: "confirmed",
    finding: "Decided conservatively: Canadian copy says deadlines and reminders from your records, never that we file or that a company is compliant. The disclaimer says so.",
    checkedOn: C,
  },
  {
    id: "ccpc-status",
    reviewer: "cpa",
    topic: "CCPC status.",
    status: "not-applicable",
    finding: "ITA s.125(7) definition confirmed (private Canadian corporation not controlled by non-residents or public corporations, alone or combined). The pack never decides CCPC status: the user sets the flag and the estimate says it relies on it.",
    checkedOn: C,
  },
  {
    id: "option-tax",
    reviewer: "cpa",
    topic: "Stock option benefit rules.",
    status: "confirmed",
    finding:
      "Confirmed in ITA s.7 and s.110: one-half deduction under (d) when the price is not below FMV at grant and the employee deals at arm's length; (d.1) for CCPC shares held two years; $200,000 annual vesting limit for 'specified persons' (non-CCPC with group revenue over $500 million) for options granted after 2021-06-30; employee notice within 30 days of the agreement and CRA notice in prescribed form by the filing-due date. CRA page: T4 codes 38/39/41; non-CCPC withholding of income tax and CPP. Quebec provincial treatment is not modelled.",
    checkedOn: C,
  },
  {
    id: "lcge-indexed",
    reviewer: "cpa",
    topic: "Lifetime capital gains exemption amount.",
    status: "confirmed",
    finding: "CRA indexation table: $1,275,000 for 2026 and $1,308,150 for 2027; $1,250,000 from 2024-06-25 through 2025.",
    checkedOn: C,
  },
  {
    id: "canada-growth-incentive",
    reviewer: "cpa",
    topic: "Proposed $15M Canada Growth Incentive (Budget 2026).",
    status: "watch",
    finding: "Proposed on 2026-11-05, not enacted. Never used in a calculation.",
    checkedOn: C,
  },
  {
    id: "rsu-three-year",
    reviewer: "cpa",
    topic: "RSU settlement and the salary deferral arrangement rules.",
    status: "confirmed",
    finding: "ITA s.248(1) 'salary deferral arrangement' para (k) excludes a bonus for services in a year paid within 3 years after the end of that year.",
    checkedOn: C,
  },
  {
    id: "our-sales-tax",
    reviewer: "cpa",
    topic: "GST/HST and QST on our own subscription.",
    status: "open",
    finding:
      "CRA: the simplified regime covers non-resident vendors whose sales to Canadian consumers and other recipients not registered for GST/HST exceed $30,000 in 12 months. Sales only to registered businesses appear outside it, but the page doesn't say so in one sentence. Canadian billing is off (payments.provider 'none') until the merchant-of-record setup is decided.",
    checkedOn: C,
  },
  {
    id: "payroll-rates",
    reviewer: "cpa",
    topic: "Payroll contribution rates.",
    status: "not-applicable",
    finding: "The pack does not run payroll or encode CPP, EI, QPP or QPIP rates.",
    checkedOn: C,
  },
  {
    id: "quebec-law-25-pia",
    reviewer: "privacy",
    topic: "Holding Quebec customers' personal information outside Quebec.",
    status: "open",
    finding:
      "Confirmed (P-39.1 s.17, updated to 2026-10-15): before communicating personal information outside Quebec, including to a service provider, the enterprise must do a privacy impact assessment and sign a written agreement reflecting it; the highest authority is the privacy officer by default and the title and contact go on the website; incidents with a risk of serious injury go to the Commission and the people affected. This is an action for us (write the assessment and agreements), not something research can close.",
    checkedOn: C,
  },
];
