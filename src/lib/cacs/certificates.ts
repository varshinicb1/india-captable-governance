/**
 * Common CA/CS certificates built from the client's records on Stakethread (pure, client-safe, unit-tested).
 *
 * WORDING STATUS: every paragraph here is a neutral, factual first draft written by Stakethread, not a format
 * prescribed by ICAI or ICSI. It must be reviewed and adopted by a practising CA/CS before the first real use.
 * Each certificate carries `reviewNotes` that print on the preview (never on the final page) so the signer
 * sees what to check. See docs/cacs-certificates.md for the sign-off list.
 */

export const CERT_KINDS = ["shareholding", "directors", "loans", "turnover", "networth"] as const;
export type CertKind = (typeof CERT_KINDS)[number];

export const CERT_LABELS: Record<CertKind, { title: string; blurb: string }> = {
  shareholding: { title: "Shareholding pattern", blurb: "Who holds the shares, by class, from the cap table on Stakethread." },
  directors: { title: "List of directors", blurb: "Directors in office with DIN and date of appointment, from the register." },
  loans: { title: "Existing loans", blurb: "Borrowings outstanding on a date: lender, facility, amount, security." },
  turnover: { title: "Turnover", blurb: "Revenue from operations for the years you enter, from the financial statements." },
  networth: { title: "Net worth", blurb: "Net worth on a balance sheet date, with the working shown." },
};

export interface CertCompany {
  name: string;
  cin: string;
  address: string;
}

export interface CertSigner {
  firmName: string;
  firmRegNo: string;
  memberName: string;
  membershipNo: string;
  /** "CA" (ICAI) or "CS" (ICSI). */
  body: "CA" | "CS";
  place: string;
  date: string;
  udin: string;
  purpose: string;
  addressee: string;
}

export interface Holding {
  holder: string;
  holderType: string;
  kind: string;
  shares: number;
}

export interface DirectorIn {
  name: string;
  din: string | null;
  designation: string;
  appointedOn: string;
  active: boolean;
}

export interface LoanIn {
  lender: string;
  facility: string;
  sanctionedInr: number | null;
  outstandingInr: number;
  security: string;
}

export interface TurnoverIn {
  year: string;
  revenueInr: number;
}

export interface NetWorthIn {
  paidUpCapitalInr: number;
  securitiesPremiumInr: number;
  freeReservesInr: number;
  profitLossBalanceInr: number;
  deductionsInr: number;
}

export interface CertTable {
  head: string[];
  rows: string[][];
  /** Column indexes that hold numbers (right-aligned, tabular). */
  numeric: number[];
  total?: string[];
}

export interface Certificate {
  kind: CertKind;
  title: string;
  addressee: string;
  paragraphs: string[];
  table: CertTable | null;
  closing: string[];
  /** What the signer must check. Shown on the preview only. */
  reviewNotes: string[];
  /** Missing inputs that stop the certificate from being issued. */
  missing: string[];
}

const inr = (n: number) =>
  `₹${(Math.round(n * 100) / 100).toLocaleString("en-IN", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const num = (n: number) => Math.round(n).toLocaleString("en-IN");
const pct = (n: number) => `${n.toFixed(2)}%`;

export function longDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

const SHARE_KIND_LABEL: Record<string, string> = { equity: "Equity shares", ccps: "Compulsorily convertible preference shares" };

function intro(company: CertCompany, basis: string): string {
  const cin = company.cin ? ` (CIN ${company.cin})` : "";
  const addr = company.address ? `, having its registered office at ${company.address}` : "";
  return `We have examined ${basis} of ${company.name}${cin}${addr} (the "Company"), and the information and explanations given to us by its management.`;
}

function signerMissing(s: CertSigner): string[] {
  const m: string[] = [];
  if (!s.firmName.trim()) m.push("Firm name");
  if (!s.memberName.trim()) m.push("Signing member's name");
  if (!s.membershipNo.trim()) m.push("Membership number");
  if (!s.place.trim()) m.push("Place");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date)) m.push("Date");
  return m;
}

const COMMON_NOTES = [
  "Wording is a Stakethread first draft, not an ICAI/ICSI format. Adopt or edit it before issuing.",
  "Generate a UDIN for this certificate on the ICAI or ICSI portal and enter it before printing the final copy.",
  "Check the figures against the source documents named in the certificate; Stakethread data may be incomplete.",
];

const USE_RESTRICTION = (purpose: string) =>
  purpose.trim()
    ? `This certificate is issued at the request of the Company for the purpose of ${purpose.trim()} and should not be used for any other purpose.`
    : "This certificate is issued at the request of the Company and should not be used for any other purpose without our consent.";

export function shareholdingCertificate(company: CertCompany, asOn: string, holdings: Holding[], signer: CertSigner): Certificate {
  const shares = holdings.filter((h) => (h.kind === "equity" || h.kind === "ccps") && h.shares > 0);
  const byKind = new Map<string, number>();
  for (const h of shares) byKind.set(h.kind, (byKind.get(h.kind) ?? 0) + h.shares);
  const grand = shares.reduce((a, h) => a + h.shares, 0);
  const rows = [...shares]
    .sort((a, b) => a.kind.localeCompare(b.kind) * -1 || b.shares - a.shares)
    .map((h, i) => [String(i + 1), h.holder, SHARE_KIND_LABEL[h.kind] ?? h.kind, num(h.shares), pct(((h.shares) / (byKind.get(h.kind) || 1)) * 100), pct((h.shares / (grand || 1)) * 100)]);
  const missing = signerMissing(signer);
  if (shares.length === 0) missing.push("Shareholders on the cap table");
  return {
    kind: "shareholding",
    title: "Certificate of shareholding pattern",
    addressee: signer.addressee,
    paragraphs: [
      intro(company, "the register of members and the share allotment records maintained"),
      `On the basis of our examination, we certify that the shareholding pattern of the Company as on ${longDate(asOn)} is as follows:`,
    ],
    table: {
      head: ["No.", "Name of shareholder", "Class of shares", "Shares held", "% of class", "% of total"],
      rows,
      numeric: [3, 4, 5],
      total: ["", "Total", "", num(grand), "", grand ? "100.00%" : ""],
    },
    closing: [USE_RESTRICTION(signer.purpose)],
    reviewNotes: [
      ...COMMON_NOTES,
      "Figures come from the cap table on Stakethread. Tie them to the register of members (MGT-1) and the latest allotment returns (PAS-3).",
      "Percentages of total treat preference shares as if they were equity. If the requester wants voting rights or a fully diluted view, change the table.",
      "Options, convertible notes and SAFEs are not shares and are left out.",
    ],
    missing,
  };
}

export function directorsCertificate(company: CertCompany, asOn: string, directors: DirectorIn[], signer: CertSigner): Certificate {
  const live = directors.filter((d) => d.active && d.name.trim());
  const missing = signerMissing(signer);
  if (live.length === 0) missing.push("Directors in the register");
  if (live.some((d) => !d.din)) missing.push("DIN for every director");
  return {
    kind: "directors",
    title: "Certificate of directors",
    addressee: signer.addressee,
    paragraphs: [
      intro(company, "the register of directors and key managerial personnel and the records on the MCA portal"),
      `On the basis of our examination, we certify that the following persons are the directors of the Company as on ${longDate(asOn)}:`,
    ],
    table: {
      head: ["No.", "Name", "DIN", "Designation", "Date of appointment"],
      rows: live.map((d, i) => [String(i + 1), d.name, d.din ?? "", d.designation.replace(/_/g, " "), d.appointedOn ? longDate(d.appointedOn) : ""]),
      numeric: [],
    },
    closing: [USE_RESTRICTION(signer.purpose)],
    reviewNotes: [
      ...COMMON_NOTES,
      "Names, DINs and dates come from the Stakethread director register. Check them against the MCA master data for the company on the date of the certificate.",
      "Check that no DIN is deactivated and that every appointment and cessation has its DIR-12 filed.",
    ],
    missing,
  };
}

export function loansCertificate(company: CertCompany, asOn: string, loans: LoanIn[], signer: CertSigner): Certificate {
  const rows = loans.filter((l) => l.lender.trim());
  const total = rows.reduce((a, l) => a + (l.outstandingInr || 0), 0);
  const missing = signerMissing(signer);
  return {
    kind: "loans",
    title: "Certificate of borrowings outstanding",
    addressee: signer.addressee,
    paragraphs: [
      intro(company, "the books of account, loan statements and sanction letters, and the register of charges"),
      rows.length
        ? `On the basis of our examination, we certify that the borrowings of the Company outstanding as on ${longDate(asOn)} are as follows:`
        : `On the basis of our examination, we certify that the Company had no borrowings outstanding as on ${longDate(asOn)}.`,
    ],
    table: rows.length
      ? {
          head: ["No.", "Lender", "Facility", "Sanctioned", "Outstanding", "Security"],
          rows: rows.map((l, i) => [String(i + 1), l.lender, l.facility, l.sanctionedInr == null ? "" : inr(l.sanctionedInr), inr(l.outstandingInr || 0), l.security || "Unsecured"]),
          numeric: [3, 4],
          total: ["", "Total", "", "", inr(total), ""],
        }
      : null,
    closing: [USE_RESTRICTION(signer.purpose)],
    reviewNotes: [
      ...COMMON_NOTES,
      "Loan figures are typed in by your firm; Stakethread does not hold the company's books. Confirm each balance with the lender's statement.",
      "Match secured loans to charges registered with the ROC (CHG-1) and check for loans from directors or related parties.",
      "A 'no borrowings' certificate needs particular care: check the books and the MCA charge index before signing.",
    ],
    missing,
  };
}

export function turnoverCertificate(company: CertCompany, years: TurnoverIn[], signer: CertSigner, source: string): Certificate {
  const rows = years.filter((y) => y.year.trim());
  const missing = signerMissing(signer);
  if (rows.length === 0) missing.push("At least one year's turnover");
  return {
    kind: "turnover",
    title: "Certificate of turnover",
    addressee: signer.addressee,
    paragraphs: [
      intro(company, source.trim() ? source.trim() : "the audited financial statements"),
      "On the basis of our examination, we certify that the revenue from operations of the Company was as follows:",
    ],
    table: {
      head: ["Financial year", "Revenue from operations"],
      rows: rows.map((y) => [y.year, inr(y.revenueInr || 0)]),
      numeric: [1],
    },
    closing: [USE_RESTRICTION(signer.purpose)],
    reviewNotes: [
      ...COMMON_NOTES,
      "Turnover figures are typed in by your firm. Say in the certificate whether they are audited, provisional or from GST returns.",
      "Some requesters (tenders, MSME, banks) define turnover differently, for example including other income or excluding GST. Check their format first.",
    ],
    missing,
  };
}

export function netWorthValue(n: NetWorthIn): number {
  return n.paidUpCapitalInr + n.securitiesPremiumInr + n.freeReservesInr + n.profitLossBalanceInr - n.deductionsInr;
}

export function netWorthCertificate(company: CertCompany, asOn: string, n: NetWorthIn, signer: CertSigner): Certificate {
  const missing = signerMissing(signer);
  const value = netWorthValue(n);
  return {
    kind: "networth",
    title: "Certificate of net worth",
    addressee: signer.addressee,
    paragraphs: [
      intro(company, `the audited balance sheet as at ${longDate(asOn)}`),
      `On the basis of our examination, we certify that the net worth of the Company as at ${longDate(asOn)} was ${inr(value)}, worked out as follows:`,
    ],
    table: {
      head: ["Particulars", "Amount"],
      rows: [
        ["Paid-up share capital", inr(n.paidUpCapitalInr)],
        ["Securities premium", inr(n.securitiesPremiumInr)],
        ["Reserves created out of profits", inr(n.freeReservesInr)],
        ["Balance in profit and loss account (credit +, debit -)", inr(n.profitLossBalanceInr)],
        ["Less: accumulated losses, deferred and miscellaneous expenditure not written off", `- ${inr(n.deductionsInr)}`],
      ],
      numeric: [1],
      total: ["Net worth", inr(value)],
    },
    closing: [USE_RESTRICTION(signer.purpose)],
    reviewNotes: [
      ...COMMON_NOTES,
      "The working follows the heads of the net worth definition in section 2(57) of the Companies Act, 2013 as Stakethread reads it; confirm before use. Revaluation reserves, write-back of depreciation and amalgamation reserves stay out.",
      "Do not count an accumulated loss twice: enter it either as a debit balance in profit and loss or as a deduction, not both.",
      "Banks, embassies and tender authorities may ask for net worth on their own definition. Follow their format if they give one.",
      ...(value < 0 ? ["Net worth is negative. Make sure that is what the certificate should say."] : []),
    ],
    missing,
  };
}

export function certificateText(c: Certificate, company: CertCompany, signer: CertSigner): string {
  const lines: string[] = [];
  if (c.addressee.trim()) lines.push(c.addressee.trim(), "");
  lines.push(c.title.toUpperCase(), "", ...c.paragraphs.flatMap((p) => [p, ""]));
  if (c.table) {
    lines.push(c.table.head.join(" | "));
    for (const r of c.table.rows) lines.push(r.join(" | "));
    if (c.table.total) lines.push(c.table.total.join(" | "));
    lines.push("");
  }
  lines.push(...c.closing.flatMap((p) => [p, ""]));
  lines.push(
    `For ${signer.firmName}`,
    signer.body === "CA" ? `Chartered Accountants${signer.firmRegNo ? ` · FRN ${signer.firmRegNo}` : ""}` : `Company Secretaries${signer.firmRegNo ? ` · ${signer.firmRegNo}` : ""}`,
    "",
    signer.memberName,
    `${signer.body === "CA" ? "Membership No." : "Membership No. / CP No."} ${signer.membershipNo}`,
    signer.udin ? `UDIN: ${signer.udin}` : "UDIN: (to be generated)",
    `Place: ${signer.place}`,
    `Date: ${longDate(signer.date)}`,
  );
  void company;
  return lines.join("\n");
}
