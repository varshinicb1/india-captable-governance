/**
 * Reads what a Corporate Identity Number says about a company, so a CA/CS firm can paste a list of CINs
 * and get a pre-filled client row without a paid MCA data feed. Pure, no I/O.
 *
 * CIN layout (21 characters): L|U · 5-digit NIC industry code · 2-letter state · 4-digit year ·
 * 3-letter ownership type · 6-digit registration number. Example: U62099TS2025PTC197309.
 */

export const STATE_CODES: Record<string, string> = {
  AN: "Andaman and Nicobar Islands",
  AP: "Andhra Pradesh",
  AR: "Arunachal Pradesh",
  AS: "Assam",
  BR: "Bihar",
  CH: "Chandigarh",
  CT: "Chhattisgarh",
  CG: "Chhattisgarh",
  DD: "Daman and Diu",
  DN: "Dadra and Nagar Haveli",
  DL: "Delhi",
  GA: "Goa",
  GJ: "Gujarat",
  HP: "Himachal Pradesh",
  HR: "Haryana",
  JH: "Jharkhand",
  JK: "Jammu and Kashmir",
  KA: "Karnataka",
  KL: "Kerala",
  LA: "Ladakh",
  LD: "Lakshadweep",
  MH: "Maharashtra",
  ML: "Meghalaya",
  MN: "Manipur",
  MP: "Madhya Pradesh",
  MZ: "Mizoram",
  NL: "Nagaland",
  OR: "Odisha",
  OD: "Odisha",
  PB: "Punjab",
  PY: "Puducherry",
  RJ: "Rajasthan",
  SK: "Sikkim",
  TN: "Tamil Nadu",
  TG: "Telangana",
  TS: "Telangana",
  TR: "Tripura",
  UP: "Uttar Pradesh",
  UR: "Uttarakhand",
  UK: "Uttarakhand",
  WB: "West Bengal",
};

export const COMPANY_TYPES: Record<string, string> = {
  PTC: "Private limited company",
  PLC: "Public limited company",
  OPC: "One person company",
  NPL: "Section 8 (not for profit) company",
  FTC: "Subsidiary of a foreign company",
  GOI: "Government of India company",
  SGC: "State government company",
  FLC: "Financial lease company",
  GAP: "Public company limited by guarantee",
  GAT: "Private company limited by guarantee",
  ULL: "Unlimited public company",
  ULT: "Unlimited private company",
};

/** Broad sector from the first two digits of the NIC 2008 code (division). */
export function sectorFromNic(nic: string): string {
  const d = Number(nic.slice(0, 2));
  if (!Number.isFinite(d)) return "Unspecified";
  if (d <= 3) return "Agriculture";
  if (d <= 9) return "Mining";
  if (d <= 33) return "Manufacturing";
  if (d === 35) return "Energy";
  if (d <= 39) return "Water and waste";
  if (d <= 43) return "Construction";
  if (d <= 47) return "Trade";
  if (d <= 53) return "Logistics";
  if (d <= 56) return "Hospitality";
  if (d <= 61) return "Media and telecom";
  if (d <= 63) return "Software and IT";
  if (d <= 66) return "Financial services";
  if (d === 68) return "Real estate";
  if (d <= 75) return "Professional services";
  if (d <= 82) return "Business services";
  if (d === 84) return "Public administration";
  if (d === 85) return "Education";
  if (d <= 88) return "Healthcare";
  if (d <= 93) return "Arts and recreation";
  return "Other services";
}

export interface CinInfo {
  cin: string;
  listed: boolean;
  nic: string;
  sector: string;
  stateCode: string;
  state: string;
  year: number;
  typeCode: string;
  type: string;
  registrationNo: string;
}

const CIN_RE = /^([LU])(\d{5})([A-Z]{2})(\d{4})([A-Z]{3})(\d{6})$/;
/** LLPIN: AAA-1234 (three letters, hyphen, four digits). */
const LLPIN_RE = /^[A-Z]{3}-\d{4}$/;

export function normaliseCin(raw: string): string {
  return raw.toUpperCase().replace(/[\s.]/g, "");
}

export function parseCin(raw: string, thisYear = new Date().getFullYear()): CinInfo | null {
  const cin = normaliseCin(raw);
  const m = CIN_RE.exec(cin);
  if (!m) return null;
  const [, lu, nic, stateCode, yearStr, typeCode, registrationNo] = m;
  const year = Number(yearStr);
  if (year < 1850 || year > thisYear) return null;
  const state = STATE_CODES[stateCode!];
  if (!state) return null;
  return {
    cin,
    listed: lu === "L",
    nic: nic!,
    sector: sectorFromNic(nic!),
    stateCode: stateCode!,
    state,
    year,
    typeCode: typeCode!,
    type: COMPANY_TYPES[typeCode!] ?? "Company",
    registrationNo: registrationNo!,
  };
}

export function isLlpin(raw: string): boolean {
  return LLPIN_RE.test(raw.trim().toUpperCase());
}

/** One row for bulk onboarding, ready to post to /api/startups. */
export interface OnboardRow {
  line: number;
  name: string;
  cin: string;
  sector: string;
  city: string;
  state: string;
  incorporationYear: number;
  authorisedShares: number;
  founderName: string;
  email: string;
  stage: string;
  problems: string[];
  /** Already a client of this firm (same CIN). */
  duplicate: boolean;
}

/** Splits one CSV line, honouring double quotes. */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === "," || ch === "\t") {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

const HEADER_ALIASES: Record<string, keyof OnboardRow | "authorised"> = {
  name: "name",
  "company name": "name",
  company: "name",
  cin: "cin",
  "cin / llpin": "cin",
  sector: "sector",
  industry: "sector",
  city: "city",
  state: "state",
  year: "incorporationYear",
  "incorporation year": "incorporationYear",
  "year of incorporation": "incorporationYear",
  "authorised shares": "authorised",
  authorised: "authorised",
  founder: "founderName",
  "founder name": "founderName",
  director: "founderName",
  email: "email",
  "contact email": "email",
};

/**
 * Turns a pasted CIN list or a CSV (with a header row) into onboarding rows. A plain list puts one CIN
 * per line, optionally followed by a comma and the company name. Rows are capped at 200 per paste.
 */
export function parseOnboardingInput(text: string, existingCins: Iterable<string> = [], thisYear = new Date().getFullYear()): OnboardRow[] {
  const existing = new Set([...existingCins].map(normaliseCin));
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  if (lines.length === 0) return [];
  const head = splitCsvLine(lines[0]!).map((h) => h.toLowerCase().replace(/\s+/g, " ").trim());
  const hasHeader = head.some((h) => HEADER_ALIASES[h] === "name") || (head.includes("cin") && head.length > 1);
  const columns = hasHeader ? head.map((h) => HEADER_ALIASES[h] ?? null) : null;
  const body = (hasHeader ? lines.slice(1) : lines).slice(0, 200);
  const seen = new Set<string>();

  return body.map((line, i) => {
    const cells = splitCsvLine(line);
    const get = (key: keyof OnboardRow | "authorised") => {
      if (!columns) return "";
      const idx = columns.indexOf(key);
      return idx >= 0 ? (cells[idx] ?? "") : "";
    };
    const rawCin = columns ? get("cin") : (cells.find((c) => CIN_RE.test(normaliseCin(c)) || isLlpin(c)) ?? cells[0] ?? "");
    const cin = normaliseCin(rawCin);
    const name = columns ? get("name") : (cells.find((c) => c && normaliseCin(c) !== cin) ?? "");
    const info = parseCin(cin, thisYear);
    const problems: string[] = [];
    if (!cin) problems.push("No CIN");
    else if (!info && !isLlpin(cin)) problems.push("CIN doesn't look right (21 characters, like U62099TS2025PTC197309)");
    if (isLlpin(cin)) problems.push("LLPs aren't supported yet");
    if (!name || name.length < 2) problems.push("Add the company name");
    const yearCell = Number(get("incorporationYear"));
    const authCell = Number(String(get("authorised")).replace(/,/g, ""));
    const email = get("email").trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) problems.push("Email doesn't look right");
    const duplicate = Boolean(cin) && (existing.has(cin) || seen.has(cin));
    if (cin) seen.add(cin);
    return {
      line: i + 1 + (hasHeader ? 1 : 0),
      name: name.trim(),
      cin,
      sector: get("sector") || info?.sector || "Unspecified",
      city: get("city"),
      state: get("state") || info?.state || "",
      incorporationYear: Number.isInteger(yearCell) && yearCell >= 1850 && yearCell <= thisYear ? yearCell : (info?.year ?? thisYear),
      authorisedShares: Number.isFinite(authCell) && authCell >= 1 ? Math.floor(authCell) : 100_000,
      founderName: get("founderName"),
      email,
      stage: info?.type ?? "Private limited company",
      problems,
      duplicate,
    };
  });
}
