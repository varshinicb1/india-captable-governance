/**
 * Closing checklist for a priced round in an Indian private company (CCPS or equity, resident or foreign
 * investors). Each item says who usually prepares it and which vault folder holds the signed copy, so the
 * closing binder can be put together from the vault. Drafts for CS review, not legal advice.
 */

export type ClosingPhase = "Before signing" | "Signing" | "Allotment" | "After allotment";

export interface ClosingItem {
  id: string;
  phase: ClosingPhase;
  label: string;
  owner: "Company" | "CS" | "Investor counsel" | "Company counsel" | "Valuer" | "Bank" | "Investor";
  folder: string;
  /** Only for rounds with a foreign (non-resident) investor. */
  foreignOnly?: boolean;
  note?: string;
}

export const CLOSING_ITEMS: ClosingItem[] = [
  { id: "term_sheet", phase: "Before signing", label: "Signed term sheet", owner: "Investor", folder: "agreement" },
  { id: "dd_report", phase: "Before signing", label: "Legal and financial due-diligence reports, with disclosure letter", owner: "Investor counsel", folder: "agreement" },
  { id: "valuation", phase: "Before signing", label: "Valuation report (Rule 57 / registered valuer)", owner: "Valuer", folder: "financial", note: "Use a report dated within 90 days of the issue" },
  { id: "fema_valuation", phase: "Before signing", label: "FEMA pricing certificate (CA or merchant banker)", owner: "Valuer", folder: "financial", foreignOnly: true, note: "Issue price must not be below fair value for non-residents" },
  { id: "authorised_capital", phase: "Before signing", label: "Increase in authorised capital, if needed (SH-7)", owner: "CS", folder: "filing" },
  { id: "aoa_amend", phase: "Before signing", label: "Amended Articles reflecting investor rights", owner: "Company counsel", folder: "incorporation" },
  { id: "board_offer", phase: "Before signing", label: "Board resolution approving the issue and offer letter", owner: "CS", folder: "board" },
  { id: "egm_notice", phase: "Before signing", label: "EGM notice with explanatory statement (s.102)", owner: "CS", folder: "shareholder" },
  { id: "special_resolution", phase: "Before signing", label: "Special resolution for private placement (s.42, s.62)", owner: "CS", folder: "shareholder" },
  { id: "mgt14", phase: "Before signing", label: "MGT-14 filed within 30 days of the special resolution", owner: "CS", folder: "filing" },
  { id: "pas4", phase: "Before signing", label: "PAS-4 private placement offer letter", owner: "CS", folder: "shareholder" },
  { id: "pas5", phase: "Before signing", label: "PAS-5 record of the private placement offer", owner: "CS", folder: "statutory_register" },
  { id: "ssa", phase: "Signing", label: "Share subscription agreement", owner: "Company counsel", folder: "agreement" },
  { id: "sha", phase: "Signing", label: "Shareholders' agreement (or amended and restated SHA)", owner: "Company counsel", folder: "agreement" },
  { id: "disclosure", phase: "Signing", label: "Disclosure letter and CP satisfaction certificate", owner: "Company counsel", folder: "agreement" },
  { id: "stamp_duty", phase: "Signing", label: "Stamp duty paid on SSA and SHA", owner: "Company", folder: "agreement" },
  { id: "kyc", phase: "Signing", label: "Investor KYC (PAN, address, demat, bank)", owner: "Investor", folder: "kyc" },
  { id: "funds", phase: "Allotment", label: "Subscription money received in a separate bank account", owner: "Bank", folder: "financial", note: "Allot within 60 days of receipt" },
  { id: "firc", phase: "Allotment", label: "FIRC and KYC report from the AD bank", owner: "Bank", folder: "filing", foreignOnly: true },
  { id: "board_allotment", phase: "Allotment", label: "Board resolution allotting the shares", owner: "CS", folder: "board" },
  { id: "pas3", phase: "Allotment", label: "PAS-3 return of allotment within 30 days", owner: "CS", folder: "filing" },
  { id: "certificates", phase: "Allotment", label: "Share certificates (SH-1) or demat credit", owner: "CS", folder: "shareholder", note: "Certificates within 2 months; demat if the company is not small" },
  { id: "register_update", phase: "Allotment", label: "Register of members and allotments updated", owner: "CS", folder: "statutory_register" },
  { id: "fc_gpr", phase: "After allotment", label: "FC-GPR on FIRMS within 30 days of allotment", owner: "CS", folder: "filing", foreignOnly: true },
  { id: "directors", phase: "After allotment", label: "Investor nominee director appointed (DIR-12), if any", owner: "CS", folder: "filing" },
  { id: "ben2", phase: "After allotment", label: "Significant beneficial owner check (BEN-1, BEN-2)", owner: "CS", folder: "filing" },
  { id: "captable", phase: "After allotment", label: "Updated cap table shared with investors", owner: "Company", folder: "shareholder" },
  { id: "closing_memo", phase: "After allotment", label: "Closing memo and closing binder", owner: "Company counsel", folder: "agreement" },
];

export interface ClosingState {
  /** item id -> done date (yyyy-mm-dd) and optional linked vault file. */
  items: Record<string, { done: boolean; fileId?: string | null; doneOn?: string | null }>;
  foreignInvestor: boolean;
}

export function applicableItems(foreignInvestor: boolean): ClosingItem[] {
  return CLOSING_ITEMS.filter((i) => foreignInvestor || !i.foreignOnly);
}

export function closingProgress(state: ClosingState): { done: number; total: number } {
  const items = applicableItems(state.foreignInvestor);
  return { done: items.filter((i) => state.items[i.id]?.done).length, total: items.length };
}
