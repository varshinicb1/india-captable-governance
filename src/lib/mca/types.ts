/**
 * Company data from the Ministry of Corporate Affairs register, in one shape whatever the source.
 *
 * Sources (see docs/mca-data.md):
 *  - "ogd": the MCA's own Company Master Data on the Government's Open Government Data platform
 *    (api.data.gov.in), free with a data.gov.in API key, under the Government Open Data Licence - India.
 *    Master data only (name, status, class, capital, address, NIC). Refreshed by MCA roughly monthly.
 *  - "sandbox": Sandbox (sandbox.co.in) MCA Company Master Data, paid. Same master-data fields.
 *  - "paste": what a CA/CS copied from the MCA V3 "View Company / LLP Master Data" page while signed in to MCA
 *    themselves (free). The only free source of directors and charges; parsed here, checked by a person.
 *
 * Nothing here is invented: a field the source does not give stays blank (or null), and every record carries
 * its source and the date it describes so the screen can say "from MCA, as of ...".
 */

export interface McaDirector {
  din: string;
  name: string;
  designation: string;
  appointedOn: string;
  ceasedOn: string;
}

export interface McaCharge {
  chargeId: string;
  holder: string;
  amountInr: number | null;
  createdOn: string;
  modifiedOn: string;
  satisfiedOn: string;
  status: string;
}

export interface McaCompany {
  cin: string;
  name: string;
  status: string;
  /** V3 "ACTIVE compliance" (INC-22A) when the source gives it. */
  activeCompliance: string;
  roc: string;
  category: string;
  subCategory: string;
  companyClass: string;
  incorporatedOn: string;
  registeredAddress: string;
  email: string;
  listed: string;
  nicCode: string;
  industry: string;
  authorisedCapitalInr: number | null;
  paidUpCapitalInr: number | null;
  lastAgmDate: string;
  lastBalanceSheetDate: string;
  directors: McaDirector[];
  charges: McaCharge[];
}

export type McaSourceId = "ogd" | "sandbox" | "paste";
export type McaPart = "master" | "directors" | "charges" | "filings";

export interface McaSnapshot {
  provider: McaSourceId;
  /** When we fetched or the person pasted it (ISO timestamp). */
  fetchedAt: string;
  /** The date the source says its data describes, if it says (YYYY-MM-DD), else "". */
  asOf: string;
  covers: McaPart[];
  company: McaCompany;
}

export interface McaProvider {
  id: Exclude<McaSourceId, "paste">;
  label: string;
  free: boolean;
  covers: McaPart[];
  configured(): boolean;
  /** null = the source has no company for this CIN. Throws on network or auth failure. */
  fetch(cin: string, signal: AbortSignal): Promise<{ company: McaCompany; asOf: string } | null>;
}

export const SOURCE_LABEL: Record<McaSourceId, string> = {
  ogd: "MCA Company Master Data (data.gov.in)",
  sandbox: "MCA master data via Sandbox",
  paste: "Copied from the MCA V3 portal",
};

export function emptyCompany(cin: string): McaCompany {
  return {
    cin,
    name: "",
    status: "",
    activeCompliance: "",
    roc: "",
    category: "",
    subCategory: "",
    companyClass: "",
    incorporatedOn: "",
    registeredAddress: "",
    email: "",
    listed: "",
    nicCode: "",
    industry: "",
    authorisedCapitalInr: null,
    paidUpCapitalInr: null,
    lastAgmDate: "",
    lastBalanceSheetDate: "",
    directors: [],
    charges: [],
  };
}

// ---------- small readers shared by providers and the paste parser ----------

export type Json = Record<string, unknown>;

/** First non-blank value among `keys`, matching keys case-insensitively. */
export function pick(o: Json | undefined | null, ...keys: string[]): string {
  if (!o || typeof o !== "object") return "";
  const lower = new Map(Object.keys(o).map((k) => [k.toLowerCase(), k]));
  for (const k of keys) {
    const real = k in o ? k : lower.get(k.toLowerCase());
    if (!real) continue;
    const v = o[real];
    if (v == null) continue;
    const s = String(v).trim();
    if (s && s !== "-" && s.toUpperCase() !== "NA" && s.toUpperCase() !== "N/A" && s.toLowerCase() !== "null") return s;
  }
  return "";
}

/** "10,00,000" / "Rs. 1,00,000.00" / "100000" -> number; "" -> null. */
export function money(s: string): number | null {
  if (!s) return null;
  const n = Number(s.replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && /\d/.test(s) ? n : null;
}

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };

/** Accepts 2025-04-01, 01/04/2025, 01-04-2025, 1-Apr-2025, 01 Apr 2025, 2025-04-01T00:00:00. Indian order (day first). "" if unsure. */
export function isoDate(s: string): string {
  const t = (s ?? "").trim();
  if (!t) return "";
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return valid(m[1]!, m[2]!, m[3]!);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  if (m) return valid(m[3]!, m[2]!.padStart(2, "0"), m[1]!.padStart(2, "0"));
  m = /^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*[\s-,]+(\d{4})$/.exec(t);
  const mon = m ? MONTHS[m[2]!.toLowerCase()] : undefined;
  if (m && mon) return valid(m[3]!, mon, m[1]!.padStart(2, "0"));
  return "";
}

function valid(y: string, mo: string, d: string): string {
  const iso = `${y}-${mo}-${d}`;
  const t = Date.parse(`${iso}T00:00:00Z`);
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== iso) return "";
  return iso;
}
