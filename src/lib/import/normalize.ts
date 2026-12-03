import type { Instrument, InstrumentKind } from "@/lib/domain/types";
import { parseCsv } from "./csv";
import { readXlsx } from "./xlsx";

/**
 * Turns whatever cap table a client hands over (founder Excel, Carta/Qapita/Eqvista export, a CS's register of
 * members, an ESOP grant sheet) into normalised instrument rows. Everything here is pure and runs in the browser,
 * so the person sees the mapping and every warning before anything is written.
 */

export type ImportField =
  | "holder"
  | "holderType"
  | "securityClass"
  | "series"
  | "shares"
  | "vestedShares"
  | "investedInr"
  | "pricePerShare"
  | "strikeInr"
  | "issueDate"
  | "email"
  | "pan"
  | "address"
  | "nationality"
  | "residentStatus"
  | "folio"
  | "notes"
  | "conversionRatio"
  | "capInr"
  | "discountPct"
  | "interestPct"
  | "ignore";

export const FIELD_LABEL: Record<ImportField, string> = {
  holder: "Stakeholder name",
  holderType: "Role",
  securityClass: "Security class",
  series: "Series / plan",
  shares: "Shares / options",
  vestedShares: "Vested",
  investedInr: "Amount invested",
  pricePerShare: "Price per share",
  strikeInr: "Exercise price",
  issueDate: "Allotment / grant date",
  email: "Email",
  pan: "PAN",
  address: "Address",
  nationality: "Nationality / country",
  residentStatus: "Residential status",
  folio: "Folio no.",
  notes: "Notes",
  conversionRatio: "Conversion ratio",
  capInr: "Valuation cap",
  discountPct: "Discount %",
  interestPct: "Interest %",
  ignore: "Ignored",
};

export type ResidentStatus = "resident" | "non_resident" | "unknown";
export type HolderCategory = "individual" | "body_corporate";

export interface ColumnMapping {
  index: number;
  header: string;
  field: ImportField | null;
  /** Wide layouts: this column holds share counts for one class (e.g. "Series A CCPS"). */
  classColumn?: { kind: InstrumentKind; series: string };
}

export interface ImportRow {
  /** 1-based line in the source sheet, for pointing people back at their file. */
  line: number;
  holder: string;
  holderType: Instrument["holderType"];
  holderTypeInferred: boolean;
  kind: InstrumentKind;
  series: string;
  shares: number;
  vestedShares: number;
  investedInr: number;
  pricePerShare: number;
  strikeInr: number;
  conversionRatio: number;
  capInr: number;
  discountPct: number;
  interestPct: number;
  issueDate: string | null;
  email: string | null;
  pan: string | null;
  address: string | null;
  nationality: string | null;
  residentStatus: ResidentStatus;
  category: HolderCategory;
  folio: string | null;
  notes: string | null;
  warnings: string[];
  errors: string[];
}

export interface ImportPreview {
  format: "csv" | "xlsx" | "json";
  sheetName: string | null;
  headerRow: number;
  layout: "long" | "wide";
  columns: ColumnMapping[];
  rows: ImportRow[];
  skipped: { line: number; reason: string }[];
  notices: string[];
  totals: {
    rows: number;
    holders: number;
    errorRows: number;
    warningRows: number;
    byKind: Partial<Record<InstrumentKind, { count: number; shares: number; investedInr: number }>>;
  };
}

export const normHeader = (h: string) =>
  h
    .toLowerCase()
    .replace(/₹/g, " inr ")
    .replace(/[^a-z0-9%]+/g, " ")
    .trim();

const EXACT: Record<string, ImportField> = {};
const alias = (field: ImportField, ...names: string[]) => names.forEach((n) => (EXACT[normHeader(n)] = field));
alias("holder", "name", "shareholder", "shareholder name", "stakeholder", "stakeholder name", "holder", "holder name",
  "name of member", "member name", "name of the member", "name of shareholder", "name of the shareholder", "investor",
  "investor name", "member", "grantee", "grantee name", "employee", "employee name", "security holder", "allottee",
  "name of allottee", "name of the allottee", "full name", "legal name", "entity name");
alias("holderType", "role", "type", "category", "holder type", "stakeholder type", "shareholder type", "relationship",
  "investor type", "stakeholder category", "member category", "category of member");
alias("securityClass", "class", "share class", "security", "security type", "instrument", "instrument type",
  "class of shares", "class of share", "type of security", "type of shares", "kind", "security class", "stock class",
  "nature of security", "class of security", "share type");
alias("series", "series", "round", "tranche", "series name", "plan", "scheme", "esop plan", "esop scheme", "round name");
alias("shares", "shares", "no of shares", "number of shares", "shares held", "no of shares held", "quantity", "units",
  "shares outstanding", "outstanding", "options", "options granted", "number of options", "no of options", "holding",
  "securities held", "no of securities", "number of securities", "count", "qty", "share count", "quantity issued", "issued shares");
alias("vestedShares", "vested", "vested options", "vested shares", "options vested", "vested units");
alias("investedInr", "amount invested", "investment", "invested", "amount", "consideration", "amount paid",
  "total consideration", "investment amount", "principal", "invested amount", "cash paid", "amount inr",
  "amount paid inr", "investment inr", "capital invested", "subscription amount", "purchase amount", "safe amount", "note amount");
alias("pricePerShare", "price", "price per share", "issue price", "share price", "subscription price",
  "issue price per share", "price inr", "allotment price", "price per security");
alias("strikeInr", "exercise price", "strike", "strike price", "grant price", "exercise price inr");
alias("issueDate", "date", "issue date", "date of allotment", "allotment date", "grant date", "date of issue",
  "investment date", "date of grant", "date of becoming member", "acquisition date", "date of investment");
alias("email", "email", "e mail", "email id", "email address", "mail");
alias("pan", "pan", "pan no", "pan number", "income tax pan", "pan card");
alias("address", "address", "registered address", "residential address", "address of member", "correspondence address");
alias("nationality", "nationality", "country", "country of residence", "residency country", "domicile", "citizenship");
alias("residentStatus", "residential status", "resident status", "residency", "resident non resident", "status",
  "fema status", "tax residency");
alias("folio", "folio", "folio no", "folio number", "ledger folio");
alias("notes", "notes", "remarks", "comments", "note", "remark");
alias("conversionRatio", "conversion ratio", "conversion");
alias("capInr", "valuation cap", "cap", "cap inr");
alias("discountPct", "discount", "discount %", "discount rate");
alias("interestPct", "interest", "interest rate", "coupon", "interest %");

export function matchField(header: string): ImportField | null {
  const h = normHeader(header);
  if (!h) return null;
  if (EXACT[h]) return EXACT[h]!;
  if (/%|percent|ownership|\bstake\b|fully diluted|\bfd\b|holding pct/.test(h) && !/discount|interest/.test(h)) return "ignore";
  if (/\bsr\b|\bs no\b|serial|^sl\b|^#$|^no$/.test(h)) return "ignore";
  if (/exercise|strike/.test(h)) return "strikeInr";
  if (/\bvested\b/.test(h) && !/unvested/.test(h)) return "vestedShares";
  if (/\bunvested\b|nominal|face value|paid up value|distinctive|certificate/.test(h)) return "ignore";
  if (/\bpan\b/.test(h)) return "pan";
  if (/e ?mail/.test(h)) return "email";
  if (/address/.test(h)) return "address";
  if (/folio/.test(h)) return "folio";
  if (/resident|residency|\bnri\b|fema/.test(h)) return "residentStatus";
  if (/nationality|country|domicile|citizenship/.test(h)) return "nationality";
  if (/\bdate\b|dated/.test(h)) return "issueDate";
  if (/interest|coupon/.test(h)) return "interestPct";
  if (/discount/.test(h)) return "discountPct";
  if (/valuation cap|\bcap\b/.test(h)) return "capInr";
  if (/conversion/.test(h)) return "conversionRatio";
  if (/price|per share|per unit/.test(h)) return "pricePerShare";
  if (/amount|invest|consideration|\bpaid\b|principal|contribut|\bvalue\b/.test(h)) return "investedInr";
  if (/class|security type|instrument|\bkind\b|nature/.test(h)) return "securityClass";
  if (/\btype\b|\brole\b|category|relationship/.test(h)) return "holderType";
  if (/name|holder|member|investor|allottee|grantee|stakeholder|employee/.test(h)) return "holder";
  if (/series|round|tranche|\bplan\b|scheme/.test(h)) return "series";
  if (/remark|note|comment/.test(h)) return "notes";
  if (/shares|units|options|quantity|\bqty\b|holding|\bno of\b|number of|securities/.test(h)) return "shares";
  return null;
}

/** Maps free-text class labels ("Series A CCPS", "Ordinary", "Option pool") to an instrument kind. */
export function classifySecurity(text: string | null | undefined): InstrumentKind | null {
  const t = normHeader(text ?? "");
  if (!t) return null;
  if (/phantom|\bsar\b|stock appreciation/.test(t)) return "phantom";
  if (/revenue|\brbf\b|rev share/.test(t)) return "rev_share";
  if (/(esop|option|stock option)s? pool|unallocated|unissued|available for grant|^pool$|\bpool\b/.test(t)) return "esop_pool";
  if (/esop|option|\bgrant|\brsu\b/.test(t)) return "esop_grant";
  if (/\bccd\b|debenture/.test(t)) return "ccd";
  if (/safe|convertible note|\bnote\b/.test(t)) return "isafe";
  if (/ccps|ocps|ocrps|preference|\bpref\b|series [a-z]\b|\bseed\b|pre series|bridge/.test(t)) return "ccps";
  if (/equity|ordinary|common|shares?$/.test(t)) return "equity";
  return null;
}

function parseHolderType(text: string | null | undefined): Instrument["holderType"] | null {
  const t = normHeader(text ?? "");
  if (!t) return null;
  if (/founder|promoter|director|co founder/.test(t)) return "founder";
  if (/\bpool\b|unallocated/.test(t)) return "pool";
  if (/employee|staff|team|esop/.test(t)) return "employee";
  if (/advis|mentor|consultant/.test(t)) return "advisor";
  if (/investor|angel|\bvc\b|fund|\blp\b|shareholder|institution|strategic/.test(t)) return "investor";
  return null;
}

const ENTITY_RE =
  /\b(fund|funds|ventures?|capital|partners|llp|ltd|limited|inc|pte|plc|gmbh|trust|angels|syndicate|investments?|holdings|corp|corporation|bank|family office|management|aif|llc|lp|technologies|private)\b/i;

export function inferCategory(name: string): HolderCategory {
  return ENTITY_RE.test(name) ? "body_corporate" : "individual";
}

/** "12,00,000", "₹ 1.5 Cr", "(500)", "40 L", "2.5k" → number. Blank or dash → null. */
export function parseNumber(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim().toLowerCase();
  if (!s || /^[-–—]+$/.test(s) || s === "nil" || s === "n/a" || s === "na") return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/₹|inr|rs\.?|usd|\$/g, "").replace(/[,\s]/g, "");
  let mult = 1;
  const suffix = s.match(/(crores?|cr|lakhs?|lacs?|lac|l|k|mn|m)$/);
  if (suffix) {
    const u = suffix[1]!;
    mult = u.startsWith("cr") ? 1e7 : u.startsWith("la") || u === "l" ? 1e5 : u === "k" ? 1e3 : 1e6;
    s = s.slice(0, -u.length);
  }
  if (s.endsWith("%")) return null;
  if (!/^-?\d*\.?\d+(e[+-]?\d+)?$/.test(s)) return Number.NaN;
  const n = Number(s) * mult;
  return negative ? -n : n;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

function iso(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return dt.toISOString().slice(0, 10);
}

/** Indian convention first: 05/04/2024 is 5 April 2024. Also ISO, 5-Apr-24, "April 5, 2024" and Excel serials. */
export function parseDate(raw: string | null | undefined): string | null | "invalid" {
  const s = (raw ?? "").trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/);
  if (m) return iso(+m[1]!, +m[2]!, +m[3]!) ?? "invalid";
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) {
    const a = +m[1]!;
    const b = +m[2]!;
    // Day-first unless that is impossible and month-first works (e.g. 04/25/2024).
    const dayFirst = iso(+m[3]!, b, a);
    if (dayFirst) return dayFirst;
    return iso(+m[3]!, a, b) ?? "invalid";
  }
  m = s.match(/^(\d{1,2})[-\s/.]?([a-z]{3,9})[-\s/.,]*(\d{2,4})$/i);
  if (m && MONTHS[m[2]!.toLowerCase().slice(0, m[2]!.toLowerCase().startsWith("sept") ? 4 : 3)]) {
    const mon = MONTHS[m[2]!.toLowerCase().slice(0, 3)]!;
    return iso(+m[3]!, mon, +m[1]!) ?? "invalid";
  }
  m = s.match(/^([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/i);
  if (m && MONTHS[m[1]!.toLowerCase().slice(0, 3)]) {
    return iso(+m[3]!, MONTHS[m[1]!.toLowerCase().slice(0, 3)]!, +m[2]!) ?? "invalid";
  }
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial > 20000 && serial < 80000) return new Date(Math.round((serial - 25569) * 86_400_000)).toISOString().slice(0, 10);
  }
  return "invalid";
}

export function parseResident(status: string | null, nationality: string | null): ResidentStatus {
  const s = normHeader(status ?? "");
  if (s) {
    if (/non|nri|\bnr\b|foreign|outside|overseas|fpi|fvci|\boci\b/.test(s)) return "non_resident";
    if (/resident|\bri\b|domestic|indian|india/.test(s)) return "resident";
  }
  const n = normHeader(nationality ?? "");
  if (n) return /\bindia\b|\bindian\b|\bin\b|\bind\b/.test(n) ? "resident" : "non_resident";
  return "unknown";
}

export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

const DEFAULT_SERIES: Record<InstrumentKind, string> = {
  equity: "Equity",
  ccps: "CCPS",
  ccd: "CCD",
  isafe: "iSAFE",
  esop_pool: "ESOP Pool",
  esop_grant: "ESOP",
  phantom: "Phantom",
  rev_share: "Revenue share",
  warrant: "Warrants",
  sar: "SARs",
};

function cleanSeriesFromHeader(header: string, kind: InstrumentKind): string {
  const s = header
    .replace(/^\s*(no\.?|number|count)\s*(of)?\s*/i, "")
    .replace(/\s*\((no\.?|nos|number|#)\)\s*$/i, "")
    .trim();
  if (kind === "equity" && /^equity( shares?)?$/i.test(s)) return "Equity";
  return s || DEFAULT_SERIES[kind];
}

function scoreHeaderRow(row: string[]): number {
  let score = 0;
  let hasHolder = false;
  for (const cell of row) {
    if (!cell || /^\d[\d,.]*$/.test(cell)) continue;
    const f = matchField(cell);
    if (f && f !== "ignore") score++;
    if (f === "holder") hasHolder = true;
    if (classifySecurity(cell)) score += 0.5;
  }
  return hasHolder ? score : score / 4;
}

function findHeaderRow(grid: string[][]): number {
  let best = -1;
  let bestScore = 0;
  for (let i = 0; i < Math.min(grid.length, 25); i++) {
    const s = scoreHeaderRow(grid[i] ?? []);
    if (s > bestScore) {
      best = i;
      bestScore = s;
    }
  }
  return bestScore >= 2 ? best : -1;
}

const TOTAL_RE = /^(sub\s*-?\s*)?totals?\b|^grand total|^total\s|^sum$/i;

function isBlank(row: string[]) {
  return row.every((c) => !c || !c.trim());
}

export function analyseGrid(
  grid: string[][],
  meta: { format: ImportPreview["format"]; sheetName?: string | null } = { format: "csv" },
  overrides: Record<number, ImportField | null> = {},
): ImportPreview {
  const notices: string[] = [];
  const skipped: ImportPreview["skipped"] = [];
  let headerIdx = findHeaderRow(grid);
  if (headerIdx < 0) headerIdx = grid.findIndex((r) => !isBlank(r));
  if (headerIdx < 0) {
    return {
      format: meta.format,
      sheetName: meta.sheetName ?? null,
      headerRow: 0,
      layout: "long",
      columns: [],
      rows: [],
      skipped: [],
      notices: ["The file is empty."],
      totals: { rows: 0, holders: 0, errorRows: 0, warningRows: 0, byKind: {} },
    };
  }

  const header = grid[headerIdx]!;
  const columns: ColumnMapping[] = header.map((h, index) => ({
    index,
    header: h,
    field: index in overrides ? overrides[index]! : matchField(h),
  }));

  // Only the first column of each field is used; later duplicates are ignored so nothing is double counted.
  const seen = new Set<ImportField>();
  for (const c of columns) {
    if (!c.field || c.field === "ignore") continue;
    if (seen.has(c.field) && c.field !== "shares") c.field = "ignore";
    else seen.add(c.field);
  }

  const hasClassColumn = columns.some((c) => c.field === "securityClass");
  let layout: ImportPreview["layout"] = "long";
  if (!hasClassColumn) {
    for (const c of columns) {
      if (c.field !== "shares" && c.field !== null) continue;
      if (!c.header.trim()) continue;
      const kind = classifySecurity(c.header);
      if (kind && !/^total/i.test(c.header.trim())) {
        c.classColumn = { kind, series: cleanSeriesFromHeader(c.header, kind) };
        c.field = "shares";
      }
    }
    const classCols = columns.filter((c) => c.classColumn);
    if (classCols.length > 0) {
      layout = classCols.length > 1 ? "wide" : "long";
      // Plain "shares" columns (e.g. a Total column) are ignored when class columns exist.
      for (const c of columns) if (c.field === "shares" && !c.classColumn) c.field = "ignore";
      if (layout === "wide") notices.push(`Read ${classCols.length} share-class columns (${classCols.map((c) => c.classColumn!.series).join(", ")}) and split each holder into one row per class.`);
    } else if (columns.some((c) => c.field === "shares")) {
      notices.push("No security class column found, so every row is treated as equity shares. Add a “Class” column to import CCPS, ESOPs or notes.");
    }
  }
  const sharesCols = columns.filter((c) => c.field === "shares");
  if (!columns.some((c) => c.classColumn) && sharesCols.length > 1) {
    for (const c of sharesCols.slice(1)) c.field = "ignore";
  }

  const col = (f: ImportField) => columns.find((c) => c.field === f)?.index;
  if (col("holder") === undefined) {
    notices.unshift(
      "Couldn't tell which column holds stakeholder names. Pick it in the column list, or start from the template.",
    );
    return { format: meta.format, sheetName: meta.sheetName ?? null, headerRow: headerIdx + 1, layout, columns, rows: [], skipped, notices, totals: summarise([]) };
  }
  const idx = {
    holder: col("holder"),
    holderType: col("holderType"),
    securityClass: col("securityClass"),
    series: col("series"),
    shares: col("shares"),
    vested: col("vestedShares"),
    invested: col("investedInr"),
    price: col("pricePerShare"),
    strike: col("strikeInr"),
    date: col("issueDate"),
    email: col("email"),
    pan: col("pan"),
    address: col("address"),
    nationality: col("nationality"),
    resident: col("residentStatus"),
    folio: col("folio"),
    notes: col("notes"),
    conversion: col("conversionRatio"),
    cap: col("capInr"),
    discount: col("discountPct"),
    interest: col("interestPct"),
  };
  const classCols = columns.filter((c) => c.classColumn);

  const rows: ImportRow[] = [];
  for (let r = headerIdx + 1; r < grid.length; r++) {
    const raw = grid[r] ?? [];
    const line = r + 1;
    if (isBlank(raw)) continue;
    const cell = (i: number | undefined) => (i === undefined ? "" : (raw[i] ?? "").trim());
    const holder = cell(idx.holder).replace(/\s+/g, " ");
    if (!holder) {
      if (raw.some((c) => parseNumber(c))) skipped.push({ line, reason: "No stakeholder name" });
      continue;
    }
    if (TOTAL_RE.test(holder)) {
      skipped.push({ line, reason: "Total row" });
      continue;
    }

    const base = {
      holder,
      email: cell(idx.email) || null,
      pan: cell(idx.pan).toUpperCase().replace(/\s/g, "") || null,
      address: cell(idx.address) || null,
      nationality: cell(idx.nationality) || null,
      folio: cell(idx.folio) || null,
      notes: cell(idx.notes) || null,
    };
    const residentStatus = parseResident(cell(idx.resident) || null, base.nationality);
    const dateRaw = cell(idx.date);
    const parsedDate = parseDate(dateRaw);
    const roleText = cell(idx.holderType);

    const pieces: { kind: InstrumentKind; series: string; sharesRaw: string; kindGuessed: boolean }[] = [];
    if (classCols.length > 0) {
      for (const c of classCols) {
        const v = cell(c.index);
        const n = parseNumber(v);
        if (n === null || n === 0) continue;
        pieces.push({ kind: c.classColumn!.kind, series: c.classColumn!.series, sharesRaw: v, kindGuessed: false });
      }
      if (pieces.length === 0) {
        if (parseNumber(cell(idx.invested))) {
          pieces.push({ kind: "isafe", series: cell(idx.series) || "Convertible note", sharesRaw: "", kindGuessed: true });
        } else {
          skipped.push({ line, reason: `No holdings for ${holder}` });
          continue;
        }
      }
    } else {
      const classText = cell(idx.securityClass);
      const seriesText = cell(idx.series);
      let kind = classifySecurity(classText) ?? classifySecurity(seriesText);
      let guessed = false;
      if (!kind && parseHolderType(roleText) === "pool") kind = "esop_pool";
      if (!kind && /pool|unallocated/i.test(holder)) kind = "esop_pool";
      if (!kind) {
        kind = "equity";
        guessed = Boolean(classText);
      }
      const series = seriesText || (classText && !guessed ? classText : DEFAULT_SERIES[kind]);
      pieces.push({ kind, series, sharesRaw: cell(idx.shares), kindGuessed: guessed });
      if (guessed) pieces[0]!.series = classText || DEFAULT_SERIES.equity;
    }

    const investedTotal = parseNumber(cell(idx.invested));
    const price = parseNumber(cell(idx.price));
    const strike = parseNumber(cell(idx.strike));
    const vestedRaw = parseNumber(cell(idx.vested));
    const conversion = parseNumber(cell(idx.conversion));
    const cap = parseNumber(cell(idx.cap));
    const discount = parseNumber(cell(idx.discount));
    const interest = parseNumber(cell(idx.interest));

    // Wide rows: the amount column belongs to the investment security, not the founder's equity.
    const amountOwner =
      pieces.length === 1 ? 0 : Math.max(0, pieces.findIndex((p) => p.kind === "ccps" || p.kind === "ccd" || p.kind === "isafe"));

    pieces.forEach((p, pi) => {
      const warnings: string[] = [];
      const errors: string[] = [];
      const shares = parseNumber(p.sharesRaw);
      if (shares !== null && Number.isNaN(shares)) errors.push(`“${p.sharesRaw}” isn't a number of shares`);
      if (shares !== null && shares < 0) errors.push("Negative share count");
      const sharesN = shares && !Number.isNaN(shares) ? shares : 0;
      if (sharesN && !Number.isInteger(sharesN)) warnings.push("Fractional shares; check the source");

      let invested = pi === amountOwner && investedTotal !== null && !Number.isNaN(investedTotal) ? investedTotal : 0;
      if (investedTotal !== null && Number.isNaN(investedTotal)) errors.push(`Amount “${cell(idx.invested)}” isn't a number`);
      let ppu = price !== null && !Number.isNaN(price) ? price : 0;
      if (!invested && ppu && sharesN && (p.kind === "equity" || p.kind === "ccps")) invested = Math.round(ppu * sharesN * 100) / 100;
      if (!ppu && invested && sharesN) ppu = Math.round((invested / sharesN) * 10000) / 10000;

      const isNote = p.kind === "ccd" || p.kind === "isafe" || p.kind === "rev_share";
      if (!isNote && sharesN <= 0 && errors.length === 0) errors.push("No share or option count");
      if (isNote && invested <= 0) errors.push("Notes need a principal amount");

      let holderType = parseHolderType(roleText);
      const inferred = holderType === null;
      if (!holderType) {
        if (p.kind === "esop_pool") holderType = "pool";
        else if (p.kind === "esop_grant" || p.kind === "phantom") holderType = "employee";
        else if (ENTITY_RE.test(holder)) holderType = "investor";
        else if (p.kind === "equity" && !invested) holderType = "founder";
        else holderType = "investor";
      }
      if (p.kind === "esop_pool") holderType = "pool";

      let vested = sharesN;
      if (p.kind === "esop_grant" || p.kind === "phantom") {
        vested = vestedRaw !== null && !Number.isNaN(vestedRaw) ? Math.min(sharesN, Math.max(0, vestedRaw)) : 0;
        if (vestedRaw === null) warnings.push("No vested count; recorded as unvested");
      }
      if (p.kind === "esop_pool") vested = 0;

      if (p.kindGuessed) warnings.push(`Unrecognised class “${cell(idx.securityClass)}”; treated as equity`);
      if (parsedDate === "invalid") warnings.push(`Couldn't read date “${dateRaw}”`);
      if (base.pan && !PAN_RE.test(base.pan)) warnings.push(`PAN “${base.pan}” doesn't look valid`);
      if (holderType !== "pool" && (p.kind === "equity" || p.kind === "ccps") && !parsedDate) warnings.push("No allotment date");
      if (holderType === "investor" && residentStatus === "unknown") warnings.push("Residency unknown (needed for FEMA reporting)");

      rows.push({
        line,
        holder,
        holderType,
        holderTypeInferred: inferred,
        kind: p.kind,
        series: p.series,
        shares: p.kind === "ccd" || p.kind === "isafe" || p.kind === "rev_share" ? Math.max(0, sharesN) : sharesN,
        vestedShares: vested,
        investedInr: invested,
        pricePerShare: ppu,
        strikeInr: strike !== null && !Number.isNaN(strike) ? strike : p.kind === "esop_grant" ? ppu : 0,
        conversionRatio: conversion && conversion > 0 ? conversion : 1,
        capInr: cap && cap > 0 ? cap : 0,
        discountPct: discount && discount > 0 ? (discount < 1 ? discount * 100 : discount) : 0,
        interestPct: interest && interest > 0 ? (interest < 1 ? interest * 100 : interest) : 0,
        issueDate: parsedDate === "invalid" ? null : parsedDate,
        email: base.email,
        pan: base.pan,
        address: base.address,
        nationality: base.nationality,
        residentStatus,
        category: inferCategory(holder),
        folio: base.folio,
        notes: base.notes,
        warnings,
        errors,
      });
    });
  }

  const dupKeys = new Map<string, number>();
  for (const r of rows) {
    const k = `${r.holder.toLowerCase()}|${r.kind}|${r.series.toLowerCase()}|${r.shares}|${r.issueDate ?? ""}`;
    const prev = dupKeys.get(k);
    if (prev) r.warnings.push(`Looks like a duplicate of line ${prev}`);
    else dupKeys.set(k, r.line);
  }

  return { format: meta.format, sheetName: meta.sheetName ?? null, headerRow: headerIdx + 1, layout, columns, rows, skipped, notices, totals: summarise(rows) };
}

export function summarise(rows: ImportRow[]): ImportPreview["totals"] {
  const byKind: ImportPreview["totals"]["byKind"] = {};
  for (const r of rows) {
    if (r.errors.length) continue;
    const k = (byKind[r.kind] ??= { count: 0, shares: 0, investedInr: 0 });
    k.count++;
    k.shares += r.shares;
    k.investedInr += r.investedInr;
  }
  return {
    rows: rows.length,
    holders: new Set(rows.map((r) => r.holder.toLowerCase())).size,
    errorRows: rows.filter((r) => r.errors.length > 0).length,
    warningRows: rows.filter((r) => r.errors.length === 0 && r.warnings.length > 0).length,
    byKind,
  };
}

function jsonToGrid(text: string): string[][] {
  const data = JSON.parse(text) as unknown;
  const list = Array.isArray(data)
    ? data
    : data && typeof data === "object"
      ? (Object.values(data as Record<string, unknown>).find(Array.isArray) as unknown[] | undefined)
      : undefined;
  if (!list || list.length === 0) throw new Error("JSON file has no list of rows.");
  const keys: string[] = [];
  for (const item of list) if (item && typeof item === "object") for (const k of Object.keys(item)) if (!keys.includes(k)) keys.push(k);
  return [keys, ...list.map((item) => keys.map((k) => {
    const v = (item as Record<string, unknown>)[k];
    return v === null || v === undefined ? "" : String(v);
  }))];
}

/** Reads a dropped file (.xlsx, .csv, .tsv, .txt, .json) and returns the preview of the best-matching sheet. */
export async function parseImportFile(fileName: string, data: ArrayBuffer): Promise<ImportPreview & { sheets: string[] }> {
  const bytes = new Uint8Array(data);
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const lower = fileName.toLowerCase();
  if (isZip || lower.endsWith(".xlsx") || lower.endsWith(".xlsm")) {
    if (lower.endsWith(".xls") && !isZip) throw new Error("Old .xls files aren't supported. Save as .xlsx or CSV and try again.");
    const sheets = await readXlsx(bytes);
    if (sheets.length === 0) throw new Error("The workbook has no sheets.");
    let best = sheets[0]!;
    let bestScore = -1;
    for (const s of sheets) {
      const hi = findHeaderRow(s.rows);
      const score = hi < 0 ? 0 : scoreHeaderRow(s.rows[hi]!) * 1000 + (s.rows.length - hi);
      if (score > bestScore) {
        best = s;
        bestScore = score;
      }
    }
    return { ...analyseGrid(best.rows, { format: "xlsx", sheetName: best.name }), sheets: sheets.map((s) => s.name) };
  }
  if (lower.endsWith(".xls")) throw new Error("Old .xls files aren't supported. Save as .xlsx or CSV and try again.");
  const text = new TextDecoder().decode(bytes);
  if (lower.endsWith(".json") || /^\s*[[{]/.test(text)) {
    return { ...analyseGrid(jsonToGrid(text), { format: "json" }), sheets: [] };
  }
  return { ...analyseGrid(parseCsv(text), { format: "csv" }), sheets: [] };
}

/** Re-runs analysis on a grid with column overrides chosen by the person. */
export function reanalyse(grid: string[][], preview: Pick<ImportPreview, "format" | "sheetName">, overrides: Record<number, ImportField | null>) {
  return analyseGrid(grid, { format: preview.format, sheetName: preview.sheetName }, overrides);
}

/** Loads the grid for a file so the UI can re-map columns without re-reading the file. */
export async function readGrid(fileName: string, data: ArrayBuffer, sheetName?: string | null): Promise<string[][]> {
  const bytes = new Uint8Array(data);
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (isZip) {
    const sheets = await readXlsx(bytes);
    return (sheets.find((s) => s.name === sheetName) ?? sheets[0])?.rows ?? [];
  }
  const text = new TextDecoder().decode(bytes);
  if (fileName.toLowerCase().endsWith(".json") || /^\s*[[{]/.test(text)) return jsonToGrid(text);
  return parseCsv(text);
}
