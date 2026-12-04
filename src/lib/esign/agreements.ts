/**
 * Agreements that shareholders, directors and firms sign on a cap-table company: shareholders'
 * agreements, deal memos (term sheets) and other documents. They reuse the board e-sign engine
 * (envelopes, signers, hash-chained events) under the company id `startup:<uuid>`, so board
 * papers (keyed on the operations company) and agreements never mix.
 *
 * The starter texts are short skeletons for a lawyer to complete. They say so on their face.
 * No Node imports: the agreements tab uses these on the client.
 */

import type { SigningMethod } from "./providers/methods";

export type AgreementType = "shareholders_agreement" | "deal_memo" | "share_transfer" | "board_resolution" | "share_certificate" | "offer_letter" | "other";

export const AGREEMENT_LABEL: Record<AgreementType, string> = {
  shareholders_agreement: "Shareholders' agreement",
  deal_memo: "Deal memo or term sheet",
  share_transfer: "Share transfer deed (SH-4)",
  board_resolution: "Board or members' resolution",
  share_certificate: "Share certificate",
  offer_letter: "Offer or appointment letter",
  other: "Other agreement",
};

/**
 * The signing method we suggest for each kind of document. Stamped instruments get e-stamp paper, documents a
 * stranger may later rely on get Aadhaar eSign, and routine paper stays on the free simple e-signature.
 */
export const RECOMMENDED_METHOD: Record<AgreementType, SigningMethod> = {
  shareholders_agreement: "aadhaar_estamp",
  deal_memo: "simple",
  share_transfer: "aadhaar_estamp",
  board_resolution: "simple",
  share_certificate: "dsc",
  offer_letter: "simple",
  other: "simple",
};

/** Where the signed copy is filed in the company's documents. */
export const AGREEMENT_FILE_CATEGORY: Record<AgreementType, "agreement" | "shareholder" | "board" | "other"> = {
  shareholders_agreement: "agreement",
  deal_memo: "agreement",
  share_transfer: "shareholder",
  board_resolution: "board",
  share_certificate: "shareholder",
  offer_letter: "other",
  other: "agreement",
};

export const isAgreementType = (v: unknown): v is AgreementType => typeof v === "string" && v in AGREEMENT_LABEL;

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
  if (type === "share_transfer") {
    return {
      title: `Share transfer deed (SH-4) - ${c.companyName}`,
      body: `${DRAFT_NOTE.replace(/A shareholders'[\s\S]*$/, "A share transfer deed must be stamped under the state Stamp Act on the consideration, dated, and signed by the transferor and the transferee before it is lodged with the company (Sec 56, Companies Act 2013; Rule 11, Share Capital Rules). Check the duty with your CA.")}

SECURITIES TRANSFER FORM (FORM SH-4)

Date of execution: ${c.dateLabel}

Name of the company: ${c.companyName}
CIN: ${c.cin || "[CIN]"}

Parties:
${partyLines(c.parties)}

1. Description of securities: [Kind/class, nominal value, amount called up and paid up per share.]
2. Number of securities transferred: [In figures and words.]
3. Distinctive numbers: [From - to.]  Corresponding certificate numbers: [Certificate nos.]
4. Consideration received (Rs.): [In figures and words.]
5. Transferor(s): [Name, folio number, address.]
6. Transferee(s): [Name, father's/mother's/spouse's name, address, occupation, PAN, email.]
7. Value of stamp affixed: Rs. [As per the state Stamp Act.]

The transferor(s) and transferee(s) sign below electronically under the Information Technology Act, 2000.`,
    };
  }
  if (type === "board_resolution") {
    return {
      title: `Resolution - ${c.companyName}`,
      body: `CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE [BOARD OF DIRECTORS / MEMBERS] OF ${c.companyName.toUpperCase()} (CIN ${c.cin || "[CIN]"}) ON ${c.dateLabel.toUpperCase()}${place ? ` AT ${place.toUpperCase()}` : ""}

"RESOLVED THAT [write the resolution].

RESOLVED FURTHER THAT [any director / the company secretary] be and is hereby authorised to sign and file the necessary forms with the Registrar of Companies and to do all acts needed to give effect to this resolution."

Signed by:
${partyLines(c.parties)}

Board resolutions by circulation (Sec 175) and members' votes are better run from the Board tab, which counts the votes. Use this when you only need signatures on a resolution that has already been passed.`,
    };
  }
  if (type === "share_certificate") {
    return {
      title: `Share certificate - ${c.companyName}`,
      body: `SHARE CERTIFICATE

${c.companyName}
CIN: ${c.cin || "[CIN]"}
Registered office: ${place || "[Registered office]"}

Certificate no.: [No.]          Folio no.: [No.]
This is to certify that [name of the holder] is the registered holder of [number] [equity] shares of Rs. [face value] each, fully paid up, numbered [from] to [to] (both inclusive), subject to the Memorandum and Articles of Association of the Company.

Given under the common seal (if any) of the Company on ${c.dateLabel}.

Signed by:
${partyLines(c.parties)}

Rule 5(3) of the Companies (Share Capital and Debentures) Rules, 2014: signed by two directors, or by a director and the company secretary. Use the certificate built on the Capital page as the final PDF where you can.`,
    };
  }
  if (type === "offer_letter") {
    return {
      title: `Offer letter - ${c.companyName}`,
      body: `${c.dateLabel}

Dear [Name],

${c.companyName} is pleased to offer you the position of [role] on the terms below.

1. Start date: [date].  Place of work: ${place || "[city]"}.
2. Pay: [annual CTC and its break-up, as attached].
3. Probation: [months].  Notice period: [days].
4. ESOPs: [number of options, if any, under the company's ESOP scheme; vesting as in your grant letter].
5. Confidentiality and intellectual property: [as in the attached agreement].

Please sign this letter to accept the offer.

For ${c.companyName}, and accepted by:
${partyLines(c.parties)}`,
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
  "Stamp duty: a shareholders' agreement or share transfer deed is chargeable under the state Stamp Act. Choose \"Aadhaar eSign with e-stamp paper\" to have Leegality attach e-stamp paper for the duty you enter, or buy it yourself (SHCIL) before or on the signing date and attach it. An unstamped instrument can't be used as evidence until duty and penalty are paid. Stakethread does not calculate the duty: confirm it with your CA or lawyer.",
  "Not for: powers of attorney, wills, trust deeds, negotiable instruments other than cheques, or sale of immovable property (First Schedule of the IT Act).",
  "Court use: a Section 63 certificate under the Bharatiya Sakshya Adhiniyam, 2023 will be needed with the signed record.",
] as const;
