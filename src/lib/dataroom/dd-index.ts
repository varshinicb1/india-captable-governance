/**
 * Due-diligence index for an Indian private company raising money.
 *
 * Each line is a document investors' counsel normally asks for. A line is ticked when the company's own
 * records already cover it: a vault file in the right folder whose name matches, or data the app keeps
 * itself (cap table, statutory registers, ESOP grants, valuation records). Pure function, unit tested.
 */

export type DdSource = "vault" | "app" | "missing";

export interface DdFile {
  id: string;
  name: string;
  category: string;
}

export interface DdSignals {
  /** Instruments exist, so the cap table can be shown. */
  capTable: boolean;
  /** The securities ledger has events, so registers can be generated. */
  registers: boolean;
  /** ESOP grants or a pool are on the cap table. */
  esop: boolean;
  /** A valuation report has been recorded on the Capital page. */
  valuation: boolean;
}

interface DdRule {
  id: string;
  section: string;
  label: string;
  hint: string;
  /** Vault folders that may hold it. */
  categories: string[];
  /** File name must match one of these (case-insensitive). Empty means any file in the folders counts. */
  keywords?: RegExp;
  /** App data that covers it without an upload. */
  signal?: keyof DdSignals;
  /** What counts as covered by the app. */
  appNote?: string;
}

export const DD_RULES: DdRule[] = [
  // Corporate
  { id: "coi", section: "Corporate records", label: "Certificate of incorporation", hint: "And any name-change certificates", categories: ["incorporation"], keywords: /incorporat|\bcoi\b|inc-?\d/i },
  { id: "moa_aoa", section: "Corporate records", label: "MoA and AoA (latest, with amendments)", hint: "Articles must reflect investor rights from the last round", categories: ["incorporation", "shareholder"], keywords: /\bmoa\b|\baoa\b|memorandum|articles/i },
  { id: "pan_tan", section: "Corporate records", label: "PAN, TAN and GST registration", hint: "Company PAN card, TAN allotment, GST certificate", categories: ["incorporation", "kyc", "other"], keywords: /\bpan\b|\btan\b|\bgst/i },
  { id: "office", section: "Corporate records", label: "Registered office proof", hint: "Lease or NOC with a utility bill (INC-22)", categories: ["incorporation", "agreement", "other"], keywords: /lease|rent|\bnoc\b|office|inc-?22/i },
  { id: "directors_kyc", section: "Corporate records", label: "Directors' KYC and DIN details", hint: "DIR-3 KYC status, DIR-12 for changes", categories: ["kyc", "filing"], keywords: /\bdin\b|dir-?3|dir-?12|director/i },
  // Board and shareholders
  { id: "board_minutes", section: "Board and shareholders", label: "Board minutes (last 3 years)", hint: "Signed minutes, including circular resolutions", categories: ["board"] },
  { id: "member_resolutions", section: "Board and shareholders", label: "Shareholder resolutions and AGM/EGM minutes", hint: "Special resolutions with MGT-14 filings", categories: ["shareholder", "board"], keywords: /agm|egm|special|shareholder|members|resolution/i },
  { id: "registers", section: "Board and shareholders", label: "Statutory registers (members, allotments, transfers)", hint: "MGT-1, SH-6 and related registers", categories: ["statutory_register"], signal: "registers", appNote: "Generated from the securities ledger" },
  { id: "annual_returns", section: "Board and shareholders", label: "Annual returns and financial statement filings", hint: "MGT-7/7A and AOC-4 for the last 3 years", categories: ["filing"], keywords: /mgt-?7|aoc-?4|annual return/i },
  // Capital
  { id: "cap_table", section: "Share capital", label: "Fully diluted cap table", hint: "Every class, option and convertible", categories: ["shareholder"], keywords: /cap ?table/i, signal: "capTable", appNote: "Kept live in Stakethread" },
  { id: "allotment_filings", section: "Share capital", label: "Allotment filings (PAS-3, PAS-4, PAS-5)", hint: "With offer letters and bank proof of money received", categories: ["filing", "shareholder"], keywords: /pas-?[345]|allotment|private placement/i },
  { id: "fema", section: "Share capital", label: "FEMA filings (FC-GPR, FC-TRS, FLA)", hint: "Needed for every foreign investor", categories: ["filing"], keywords: /fc-?gpr|fc-?trs|\bfla\b|fema|firc|kyc report/i },
  { id: "certificates", section: "Share capital", label: "Share certificates (SH-1) or demat statements", hint: "Rule 9B demat if the company is not small", categories: ["shareholder", "statutory_register"], keywords: /sh-?1|certificate|demat|isin/i },
  { id: "valuation", section: "Share capital", label: "Valuation reports for past issues", hint: "Rule 57 / FEMA pricing reports", categories: ["financial", "shareholder", "filing"], keywords: /valuation|fmv|dcf|merchant banker/i, signal: "valuation", appNote: "Recorded on the Capital page" },
  { id: "prior_rounds", section: "Share capital", label: "Prior SHA, SSA and convertible notes", hint: "Every investment agreement and side letter", categories: ["agreement", "shareholder"], keywords: /\bsha\b|\bssa\b|shareholders|subscription|safe|ccd|note|side letter|term sheet/i },
  { id: "esop", section: "Share capital", label: "ESOP scheme, approvals and grant letters", hint: "Scheme, special resolution, grant register", categories: ["esop"], signal: "esop", appNote: "Grants are on the cap table" },
  // Financial and tax
  { id: "financials", section: "Financial and tax", label: "Audited financial statements (3 years)", hint: "With auditor's report and board report", categories: ["financial"], keywords: /audit|financial|balance sheet|p ?& ?l|profit/i },
  { id: "tax", section: "Financial and tax", label: "Income tax and GST returns", hint: "ITRs, tax audit report, GST returns", categories: ["financial", "filing"], keywords: /\bitr\b|income tax|gstr|tax audit|26as/i },
  { id: "mis", section: "Financial and tax", label: "Latest MIS and projections", hint: "Monthly management accounts and the business plan", categories: ["financial"], keywords: /\bmis\b|projection|forecast|budget|business plan/i },
  // Commercial, people and legal
  { id: "contracts", section: "Commercial and legal", label: "Key customer and vendor contracts", hint: "Top 10 by revenue or spend", categories: ["agreement"], keywords: /msa|agreement|contract|order|vendor|customer|sow/i },
  { id: "ip", section: "Commercial and legal", label: "IP assignments and trademarks", hint: "Founder and employee IP assignment, trademark filings", categories: ["agreement", "other"], keywords: /\bip\b|intellectual|trademark|patent|assignment|invention/i },
  { id: "employment", section: "Commercial and legal", label: "Founder and key employee agreements", hint: "Employment, non-compete and confidentiality", categories: ["agreement", "esop"], keywords: /employment|appointment|offer letter|founder|nda|confidential/i },
  { id: "licences", section: "Commercial and legal", label: "Business licences and registrations", hint: "Shops and establishment, DPIIT, sector licences", categories: ["incorporation", "other", "filing"], keywords: /licen[cs]e|shops|establishment|dpiit|startup india|udyam|msme/i },
  { id: "litigation", section: "Commercial and legal", label: "Litigation and notices", hint: "Pending cases, tax and regulatory notices (or a nil statement)", categories: ["other", "agreement", "filing"], keywords: /litigation|notice|dispute|legal|nil statement/i },
];

export interface DdLine {
  id: string;
  section: string;
  label: string;
  hint: string;
  source: DdSource;
  /** Vault files that matched, newest first as given. */
  files: { id: string; name: string }[];
  note: string | null;
}

export interface DdIndex {
  lines: DdLine[];
  covered: number;
  total: number;
  /** 0 to 100. */
  pct: number;
  sections: { name: string; covered: number; total: number }[];
}

export function buildDdIndex(files: DdFile[], signals: DdSignals): DdIndex {
  const lines: DdLine[] = DD_RULES.map((r) => {
    const matched = files.filter((f) => r.categories.includes(f.category) && (!r.keywords || r.keywords.test(f.name)));
    const fromApp = r.signal ? signals[r.signal] : false;
    const source: DdSource = matched.length > 0 ? "vault" : fromApp ? "app" : "missing";
    return {
      id: r.id,
      section: r.section,
      label: r.label,
      hint: r.hint,
      source,
      files: matched.slice(0, 5).map((f) => ({ id: f.id, name: f.name })),
      note: source === "app" ? (r.appNote ?? null) : null,
    };
  });
  const covered = lines.filter((l) => l.source !== "missing").length;
  const sectionNames = [...new Set(DD_RULES.map((r) => r.section))];
  return {
    lines,
    covered,
    total: lines.length,
    pct: Math.round((covered / lines.length) * 100),
    sections: sectionNames.map((name) => {
      const inSection = lines.filter((l) => l.section === name);
      return { name, covered: inSection.filter((l) => l.source !== "missing").length, total: inSection.length };
    }),
  };
}
