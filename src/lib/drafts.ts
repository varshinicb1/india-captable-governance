export type DraftType =
  | "board_notice"
  | "board_resolution"
  | "shareholder_resolution"
  | "minutes"
  | "filing_checklist";

export type DraftStatus = "draft" | "in_review" | "reviewed_by_human";

export const DRAFT_TYPES: { value: DraftType; label: string; hint: string; forms: string }[] = [
  {
    value: "board_notice",
    label: "Board meeting notice",
    hint: "Draft notice & agenda under s.173(3) / SS-1",
    forms: "SS-1",
  },
  {
    value: "board_resolution",
    label: "Board resolution",
    hint: "Draft resolution for allotment, ESOP, or share transfer",
    forms: "PAS-3 · PAS-4 · SH-4",
  },
  {
    value: "shareholder_resolution",
    label: "Shareholder resolution (EGM/AGM)",
    hint: "Draft special/ordinary resolution for preferential issue or capital alteration",
    forms: "MGT-14 · SH-7",
  },
  {
    value: "minutes",
    label: "Board meeting minutes",
    hint: "Factual skeleton minutes to be completed after meeting",
    forms: "SS-1",
  },
  {
    value: "filing_checklist",
    label: "MCA filing checklist",
    hint: "Reference checklist for PAS-3, MGT-14, SH-7, SH-4, and FEMA",
    forms: "PAS-3 · MGT-14 · SH-7 · SH-4",
  },
];

export const DRAFT_STATUS_META: Record<DraftStatus, { label: string; tone: "neutral" | "amber" | "emerald" }> = {
  draft: { label: "Draft — unreviewed", tone: "neutral" },
  in_review: { label: "In CA/CS/legal review", tone: "amber" },
  reviewed_by_human: { label: "Reviewed by qualified professional", tone: "emerald" },
};

export interface DraftInputs {
  companyName: string;
  cin?: string;
  meetingDate: string;
  meetingTime: string;
  venue: string;
  chair: string;
  agenda: string; // one item per line
  instrument: string; // e.g. Series A CCPS
  sharesOrAmount: string;
  allottee: string;
  issuePrice: string;
  signatory: string;
  resolutionKind?: "Special" | "Ordinary";
}

export const DISCLAIMER =
  "DRAFT FOR QUALIFIED HUMAN REVIEW — NOT LEGAL ADVICE. Generated from structured inputs and a generic template. Nothing in this document states or implies that any meeting was held, resolution passed, allotment or transfer completed, or MCA/FEMA filing submitted. A qualified Company Secretary (CS), Chartered Accountant (CA), or corporate lawyer must review against the company's MoA/AoA, Shareholders' Agreement, and current Indian law before use.";

const v = (s: string | undefined, fallback: string) => (s?.trim() ? s.trim() : fallback);
const agendaLines = (s: string) =>
  s
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);

export function renderDraft(type: DraftType, i: DraftInputs): { title: string; body: string } {
  const co = v(i.companyName, "[Company Name]");
  const cin = v(i.cin, "[CIN — verify on MCA master data]");
  const date = v(i.meetingDate, "[YYYY-MM-DD]");
  const time = v(i.meetingTime, "[HH:MM IST]");
  const venue = v(i.venue, "[Registered office / video-conference details]");
  const chair = v(i.chair, "[Chairperson Name, DIN: ________]");
  const inst = v(i.instrument, "[Instrument, e.g. Series A CCPS]");
  const qty = v(i.sharesOrAmount, "[Number of securities / INR amount]");
  const allottee = v(i.allottee, "[Proposed allottee / transferee name]");
  const price = v(i.issuePrice, "[Issue / transfer price per security in INR]");
  const signatory = v(i.signatory, "[Director / Company Secretary, DIN/ACS: ________]");
  const resKind = i.resolutionKind === "Ordinary" ? "ORDINARY" : "SPECIAL";
  const items = agendaLines(i.agenda);
  const agenda = (items.length ? items : ["[Agenda item 1]"]).map((a, n) => `  ${n + 1}. ${a}`).join("\n");
  const head = `${DISCLAIMER}\n\n${"=".repeat(72)}\n`;

  switch (type) {
    case "board_notice":
      return {
        title: `Board meeting notice – ${date}`,
        body: `${head}${co.toUpperCase()}
CIN: ${cin}
NOTICE OF MEETING OF THE BOARD OF DIRECTORS (DRAFT)

Notice is hereby given that a meeting of the Board of Directors of ${co} is proposed to be convened on ${date} at ${time} at ${venue}.

Proposed Agenda:
${agenda}

Video-conferencing option: [Confirm compliance with Rule 3 of Companies (Meetings of Board and its Powers) Rules, 2014 if directors join electronically.]

Compliance checks for reviewing CS/CA:
- Verify minimum 7 days' notice under Section 173(3) of the Companies Act, 2013 and Secretarial Standard SS-1 (or document shorter-notice consent conditions).
- Verify director quorum and affirmative-vote / investor consent requirements under the Articles of Association and SHA.

By order of the Board (DRAFT — UNSIGNED)
${signatory}
Date of notice: [DD/MM/YYYY]
Place: [City]

Enclosures to be attached manually by CS: [Draft agenda notes, valuation certificate if applicable, draft resolutions].`,
      };

    case "board_resolution":
      return {
        title: `Board resolution – ${inst}`,
        body: `${head}DRAFT EXTRACT OF PROPOSED BOARD RESOLUTION (NOT YET PASSED)
${co.toUpperCase()} · CIN: ${cin}

Proposed for consideration at the Board Meeting scheduled on ${date} at ${venue}:

"RESOLVED THAT, subject to the approval of the members of the Company where required, the provisions of the Memorandum and Articles of Association, and applicable sections of the Companies Act, 2013 (including Sections 42, 55, 56, 62 and 71 as applicable) and rules framed thereunder [and FEMA Non-Debt Instruments Rules, 2019 where any allottee/transferee is a non-resident], consent of the Board be and is hereby proposed to be accorded for the offer / allotment / transfer of ${qty} of ${inst} to ${allottee} at a price of ${price} per security, on the terms contained in the [Transaction Document dated __________].

RESOLVED FURTHER THAT ${signatory} be and is hereby authorised to prepare and circulate the private placement offer-cum-application letter (Form PAS-4), maintain the record of private placement offers (Form PAS-5), verify receipt of subscription funds in a separate scheduled bank account, execute share transfer instruments (Form SH-4) if applicable, and file necessary e-forms with the Registrar of Companies including Form PAS-3 (Return of Allotment) within prescribed statutory timelines upon completion of underlying corporate actions.

RESOLVED FURTHER THAT the statutory registers (including Register of Members in MGT-1 and Register of Share Transfers / Securities) be updated only after actual allotment or transfer approval."

Mandatory CA/CS/Legal Review Points:
1. Confirm authorised share capital headroom (increase requires shareholders' approval and Form SH-7).
2. Confirm registered valuer report under Section 247 / Rule 13 (and Income Tax / FEMA pricing guidelines).
3. Confirm whether pre-emptive rights, ROFR, or investor reserved matters apply under the AoA/SHA.
4. Confirm stamp duty payment and dematerialisation applicability (Rule 9B PAS Rules for non-small private companies).

Chairperson: ${chair}
[Signature block intentionally blank — NOT CERTIFIED]`,
      };

    case "shareholder_resolution":
      return {
        title: `Shareholder ${resKind.toLowerCase()} resolution – ${inst}`,
        body: `${head}DRAFT PROPOSED ${resKind} RESOLUTION OF MEMBERS (NOT YET PASSED)
${co.toUpperCase()} · CIN: ${cin}

Proposed for consideration at the Extra-Ordinary / Annual General Meeting scheduled on ${date} at ${time} at ${venue}:

"${resKind} RESOLUTION:
RESOLVED THAT pursuant to the provisions of Sections 42, 55, 61, 62(1)(c), 71 and other applicable provisions of the Companies Act, 2013 read with the Companies (Prospectus and Allotment of Securities) Rules, 2014 and Companies (Share Capital and Debentures) Rules, 2014, and subject to the Articles of Association of the Company, consent of the Members of the Company be and is hereby proposed to be accorded to the Board of Directors to [create, offer, issue and allot / alter authorised capital for] ${qty} of ${inst} to ${allottee} at an issue price of ${price} per security.

RESOLVED FURTHER THAT the Explanatory Statement pursuant to Section 102 of the Companies Act, 2013 setting out material facts (including objects of the issue, valuation basis, price justification, class of securities, pre- and post-issue shareholding pattern, and change in control if any) be finalised and verified by the Company Secretary prior to circulating the EGM/AGM notice.

RESOLVED FURTHER THAT ${signatory} be and is hereby authorised to file Form MGT-14 (and Form SH-7 if authorised capital is altered) with the Registrar of Companies within prescribed timelines after the resolution is actually passed."

Mandatory CA/CS/Legal Review Points:
- Verify EGM notice period (21 clear days under Section 101 unless shorter-notice consent is validly obtained).
- Verify whether Special Resolution (75% majority) vs Ordinary Resolution is mandated for each agenda item.
- Confirm Section 102 Explanatory Statement disclosures and PAS-4 private placement limits.

[Signature & certification block intentionally blank — DRAFT ONLY]`,
      };

    case "minutes":
      return {
        title: `Minutes skeleton – board meeting ${date}`,
        body: `${head}${co.toUpperCase()} · CIN: ${cin}
MINUTES OF THE MEETING OF THE BOARD OF DIRECTORS — SKELETON DRAFT
(TO BE COMPLETED FACTUALLY ONLY AFTER THE MEETING IS HELD)

Scheduled Date & Time: ${date} at ${time}
Venue / Mode: ${venue}
Chairperson: ${chair}

Directors Present: [Record names, DINs, and physical vs VC attendance]
In Attendance: [Company Secretary / Invitees — to be recorded]
Leave of Absence: [To be recorded]
Quorum: [To be confirmed by the Chairperson and Company Secretary]

Proceedings (record ONLY actual deliberations and decisions):
${items
  .map(
    (a, n) =>
      `  Item ${n + 1}: ${a}\n    Summary of discussion: [To be recorded after meeting]\n    Resolution / Decision: [Leave blank until actually voted upon]`,
  )
  .join("\n\n") || "  Item 1: [Agenda item to be recorded]"}

Vote of Thanks & Conclusion: Meeting concluded at [HH:MM IST].

Chairperson: ______________________     Date of Signing: ______________
Place: ______________

Statutory Reminder (SS-1): Draft minutes must be circulated to directors within 15 days of conclusion of the meeting and entered in the Minutes Book within 30 days. This skeleton does not record any event as having occurred.`,
      };

    case "filing_checklist":
      return {
        title: `MCA & FEMA filing checklist – ${inst}`,
        body: `${head}${co.toUpperCase()} · CIN: ${cin}
SECRETARIAL & MCA FILING CHECKLIST (REFERENCE DRAFT — NOTHING HAS BEEN FILED)

Proposed Transaction: ${qty} of ${inst} · Counterparty: ${allottee} · Price: ${price}

Pre-Allotment / Pre-Transfer Verification:
[ ] Review MoA & AoA for authorised capital limit, share class terms (CCPS/CCD), and investor reserved matters.
[ ] If authorised share capital must be increased: hold EGM, pass resolution, and prepare Form SH-7 (verify statutory window, typically 30 days) with altered MoA.
[ ] If preferential issue / private placement / ESOP scheme approval / AoA alteration is required: pass Special Resolution and prepare Form MGT-14 (typically within 30 days of passing).
[ ] Obtain Valuation Report from an IBBI Registered Valuer (and CA certificate under FEMA / Income Tax rules if applicable).
[ ] For private placement (s.42): prepare Form PAS-4 offer letter, maintain Form PAS-5 record, and open a separate bank account for application money.

Execution & Allotment / Transfer:
[ ] Convene Board Meeting (7 days' notice / valid shorter notice under s.173 & SS-1) to pass allotment / transfer resolution.
[ ] For secondary share transfers: verify duly stamped & executed Form SH-4 (Securities Transfer Form), board approval, and stamp duty payment.
[ ] File Form PAS-3 (Return of Allotment) with list of allottees, board/special resolutions, and valuation report (typically within 15 days for private placement under s.42 / 30 days under s.39 — verify exact rule with CS).

Post-Event Governance & Reporting:
[ ] Issue share certificates (Form SH-1) or process ISIN / dematerialisation (check Rule 9B applicability for private companies).
[ ] Update Statutory Registers (MGT-1 Register of Members, Register of Debenture Holders / Securities, Register of Transfers).
[ ] If non-resident investor / allottee: verify FEMA reporting on RBI FIRMS portal (Form FC-GPR for fresh allotment / Form FC-TRS for transfer, typically within 30 days).
[ ] Record final minutes in Minutes Book per SS-1 / SS-2 and archive signed board pack in Data Room.

IMPORTANT: Form numbers, timelines, and exemptions change frequently under MCA/RBI circulars. This checklist is a non-exhaustive reference draft owned and verified by a qualified CS/CA/lawyer.`,
      };
  }
}
