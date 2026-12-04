/** Types, labels and legal copy for e-sign. No Node imports, so client components can use it. */

export type EnvelopeKind = "document" | "circular_resolution" | "minutes" | "members_resolution";
export type ApprovalRule = "all_sign" | "sec175" | "ordinary" | "special" | "consent_95";
export type EnvelopeStatus = "draft" | "sent" | "completed" | "passed" | "failed" | "referred_to_meeting" | "voided";
export type SignerStatus = "pending" | "viewed" | "responded";
export type Decision = "sign" | "decline" | "approve" | "dissent" | "abstain" | "request_meeting" | "for" | "against";
export type Verification = "email_otp" | "account" | "link_only" | "aadhaar_esign" | "dsc" | "provider_esign";

export const RULE_LABEL: Record<ApprovalRule, string> = {
  all_sign: "Everyone signs",
  sec175: "Board resolution by circulation (Sec 175)",
  ordinary: "Members: ordinary resolution (more for than against)",
  special: "Members: special resolution (for at least 3x against)",
  consent_95: "Members: consent to shorter notice (95%)",
};

/** Which answers a signer may give under each rule. */
export const RULE_DECISIONS: Record<ApprovalRule, Decision[]> = {
  all_sign: ["sign", "decline"],
  sec175: ["approve", "dissent", "abstain", "request_meeting"],
  ordinary: ["for", "against", "abstain"],
  special: ["for", "against", "abstain"],
  consent_95: ["for", "against"],
};

export const DECISION_LABEL: Record<Decision, string> = {
  sign: "Signed",
  decline: "Declined to sign",
  approve: "Approved",
  dissent: "Dissented",
  abstain: "Abstained",
  request_meeting: "Asked for a board meeting",
  for: "Voted for",
  against: "Voted against",
};

export const VERIFICATION_LABEL: Record<Verification, string> = {
  email_otp: "One-time code sent to the signer's email",
  account: "Signed in to a verified Stakethread account with this email",
  link_only: "Possession of the private signing link only (no email code; weaker evidence)",
  aadhaar_esign: "Aadhaar eSign through Leegality (UIDAI one-time code; a reliable signature under the IT Act)",
  dsc: "Digital signature certificate through Leegality (a reliable signature under the IT Act)",
  provider_esign: "Electronic signature through Leegality, with Leegality's audit trail",
};

// ── Plain-language legal position (shown in the app and on certificates) ────

export const LEGAL_NOTICE = {
  short:
    "Signatures here are electronic signatures under the Information Technology Act, 2000. They are valid for most board and contract documents, but they are not Aadhaar eSign or a DSC.",
  points: [
    "Valid for: board and members' resolutions, consents, grant letters, NDAs, offer letters and most commercial contracts (IT Act Sec 4 and 10A). The audit trail and this certificate are the evidence of who signed and when.",
    "Weaker than Aadhaar eSign or a DSC: those are 'reliable' signatures listed in the Second Schedule of the IT Act. A simple electronic signature is still valid, but if it is challenged, the company must prove who signed, using this audit trail.",
    "Not valid for documents in the First Schedule of the IT Act: wills, powers of attorney, trust deeds, negotiable instruments other than cheques, and contracts to sell or transfer immovable property. Sign those on paper.",
    "MCA and other government e-forms still need the director's DSC. Approvals here do not file anything.",
    "Minutes: Sec 118 and SS-1 need minutes signed by the Chairperson. Keep the printed minute book page signed in ink, or sign the electronic minute book with a DSC; the approval here is supporting evidence.",
    "If a document is ever produced in court, a Section 63 certificate under the Bharatiya Sakshya Adhiniyam, 2023 will be needed alongside this record.",
  ],
} as const;
