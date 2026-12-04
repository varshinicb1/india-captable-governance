/**
 * Agreements that shareholders, directors and firms sign on a cap-table company: shareholders'
 * agreements, deal memos (term sheets) and other documents. They reuse the board e-sign engine
 * (envelopes, signers, hash-chained events) under the company id `startup:<uuid>`, so board
 * papers (keyed on the operations company) and agreements never mix.
 *
 * The starter texts are short skeletons for a lawyer to complete. They say so on their face.
 * No Node imports: the agreements tab uses these on the client.
 */

export type AgreementType = "shareholders_agreement" | "deal_memo" | "other";

export const AGREEMENT_LABEL: Record<AgreementType, string> = {
  shareholders_agreement: "Shareholders' agreement",
  deal_memo: "Deal memo or term sheet",
  other: "Other agreement",
};

export const AGREEMENT_PREFIX = "startup:";
export const agreementCompanyId = (startupId: string) => `${AGREEMENT_PREFIX}${startupId}`;

export interface AgreementParty {
  name: string;
  email: string;
  /** "Shareholder", "Director", "Investor", "Company secretary", "Witness"... */
  role: string;
}

export interface AgreementContext {
  companyName: string;
  cin: string;
  city: string;
  state: string;
  dateLabel: string;
  parties: AgreementParty[];
}

const partyLines = (parties: AgreementParty[]) =>
  parties.length === 0
    ? "[Add the parties: each shareholder, the company, and any investor or promoter.]"
    : parties.map((p, i) => `${i + 1}. ${p.name} (${p.role})`).join("\n");

const DRAFT_NOTE =
  "STARTER DRAFT. This is a skeleton, not legal advice. Have a lawyer complete and review it. A shareholders' agreement must be stamped under the state Stamp Act before or at signing (e-stamp paper can be attached), and its key terms must be mirrored in the Articles of Association to bind the company.";

export function agreementTemplate(type: AgreementType, c: AgreementContext): { title: string; body: string } {
  const place = [c.city, c.state].filter(Boolean).join(", ");
  if (type === "shareholders_agreement") {
    return {
      title: `Shareholders' agreement - ${c.companyName}`,
      body: `${DRAFT_NOTE}

SHAREHOLDERS' AGREEMENT

This agreement is made on ${c.dateLabel}${place ? ` at ${place}` : ""} between:

${c.companyName}, a company incorporated under the Companies Act, 2013 with CIN ${c.cin || "[CIN]"} (the "Company"); and

${partyLines(c.parties)}

(each a "Shareholder", together the "Parties").

1. Shareholding. The shareholding of the Company on the date of this agreement is as recorded in its register of members and set out in Schedule 1.

2. Board of directors. [Number of directors; nomination rights of each shareholder group; quorum; casting vote.]

3. Reserved matters. The Company shall not do any of the following without the prior written consent of [shareholders holding at least __% of the shares / the Investor]: [list: change of business, new securities, borrowing above Rs. __, related-party transactions, changes to the Articles, winding up].

4. Transfer of shares. [Lock-in of promoters; right of first refusal; tag-along; drag-along; permitted transfers.]

5. Pre-emptive rights. [Each Shareholder may subscribe to new securities pro rata to its holding.]

6. Information rights. [Quarterly MIS, annual audited accounts, budget.]

7. Exit. [Timelines and routes for exit.]

8. Confidentiality. Each Party shall keep confidential all information about the Company and this agreement, except as required by law.

9. Articles of Association. The Parties shall vote to amend the Articles of Association so that they reflect this agreement. If the two conflict, the Parties shall amend the Articles.

10. Governing law and disputes. This agreement is governed by the laws of India. Disputes shall be referred to arbitration under the Arbitration and Conciliation Act, 1996, seated at [city].

11. Electronic execution. The Parties agree that this agreement may be signed electronically under the Information Technology Act, 2000, and that each electronic signature binds the Party who applies it.

Schedule 1: Shareholding on the date of this agreement. [Attach the shareholding pattern export.]`,
    };
  }
  if (type === "deal_memo") {
    return {
      title: `Deal memo - ${c.companyName}`,
      body: `${DRAFT_NOTE.replace(/A shareholders'[\s\S]*$/, "A deal memo is usually non-binding except for the clauses that say they bind.")}

DEAL MEMO (TERM SHEET)

Date: ${c.dateLabel}
Company: ${c.companyName} (CIN ${c.cin || "[CIN]"})

Parties:
${partyLines(c.parties)}

1. Investment. [Amount, instrument (equity / CCPS / CCD), price per share, pre-money valuation.]
2. Use of funds. [Purpose.]
3. Board. [Investor nominee director or observer.]
4. Investor rights. [Information rights, reserved matters, anti-dilution, liquidation preference.]
5. Conditions. [Due diligence, approvals, FEMA filings for foreign investors, valuation report.]
6. Timeline. [Target signing and closing dates.]
7. Binding clauses. Only the clauses on confidentiality, exclusivity (if any), costs and governing law bind the Parties. Everything else is a statement of intent until the definitive agreements are signed.
8. Confidentiality. [As agreed.]
9. Governing law. Laws of India; courts at [city].
10. Electronic execution. The Parties agree to sign this memo electronically under the Information Technology Act, 2000.`,
    };
  }
  return {
    title: `Agreement - ${c.companyName}`,
    body: `This agreement is made on ${c.dateLabel} between ${c.companyName} (CIN ${c.cin || "[CIN]"}) and:\n\n${partyLines(c.parties)}\n\n[Write or paste the agreement here.]\n\nThe Parties agree to sign this agreement electronically under the Information Technology Act, 2000.`,
  };
}

/** What still needs a lawyer before this feature is relied on (shown in the app and kept in the docs). */
export const AGREEMENT_LEGAL_POINTS = [
  "Valid: a simple electronic signature with an email code and this audit trail is a valid way to sign a shareholders' agreement or deal memo under the IT Act, 2000 (Sections 3A, 5 and 10A).",
  "Weaker evidence than Aadhaar eSign or a DSC: those are 'reliable' signatures with a statutory presumption. With a simple signature, the company may have to prove who signed using this trail if it is ever disputed.",
  "Stamp duty: a shareholders' agreement is chargeable under the state Stamp Act. Buy e-stamp paper (SHCIL) for the right state before or on the signing date and attach it. An unstamped agreement can't be used as evidence until duty and penalty are paid.",
  "Not for: powers of attorney, wills, trust deeds, negotiable instruments other than cheques, or sale of immovable property (First Schedule of the IT Act).",
  "Court use: a Section 63 certificate under the Bharatiya Sakshya Adhiniyam, 2023 will be needed with the signed record.",
] as const;
