/**
 * Reads everything an Indian CIN, GSTIN or PAN already tells us, so onboarding can fill in the state, year of
 * incorporation, company type, industry and PAN from one number.
 *
 * There is no free, live public API for MCA company master data (data.gov.in only publishes a 2023 snapshot
 * with no API, and the MCA portal and GST search both sit behind a captcha). So we never pretend to look a
 * company up: we decode the number's own structure, which is exact, and ask the person for the rest.
 */
import { checkCin, checkGstin, checkLlpin, checkPan, panFromGstin } from "@/lib/letterhead/india-ids";

const CIN_STATES: Record<string, string> = {
  AN: "Andaman and Nicobar Islands", AP: "Andhra Pradesh", AR: "Arunachal Pradesh", AS: "Assam", BR: "Bihar",
  CH: "Chandigarh", CT: "Chhattisgarh", DL: "Delhi", DN: "Dadra and Nagar Haveli", GA: "Goa",
  GJ: "Gujarat", HP: "Himachal Pradesh", HR: "Haryana", JH: "Jharkhand", JK: "Jammu and Kashmir",
  KA: "Karnataka", KL: "Kerala", LD: "Lakshadweep", MH: "Maharashtra", ML: "Meghalaya",
  MN: "Manipur", MP: "Madhya Pradesh", MZ: "Mizoram", NL: "Nagaland", OR: "Odisha", PB: "Punjab",
  PY: "Puducherry", RJ: "Rajasthan", SK: "Sikkim", TG: "Telangana", TN: "Tamil Nadu", TR: "Tripura",
  UP: "Uttar Pradesh", UR: "Uttarakhand", WB: "West Bengal",
};

const GST_STATES: Record<string, string> = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand",
  "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim",
  "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya",
  "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh",
  "24": "Gujarat", "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "29": "Karnataka",
  "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry",
  "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
};

const CIN_TYPES: Record<string, string> = {
  PTC: "Private limited company",
  PLC: "Public limited company",
  OPC: "One Person Company",
  FTC: "Subsidiary of a foreign company",
  GOI: "Government company",
  SGC: "State government company",
  NPL: "Section 8 (not-for-profit) company",
  GAP: "Public company limited by guarantee",
  GAT: "Private company limited by guarantee",
  ULL: "Public unlimited company",
  ULT: "Private unlimited company",
};

/** NIC 2008 divisions (the first two digits of the CIN's five-digit industry code), in plain words. */
const NIC_DIVISIONS: Array<[number, number, string]> = [
  [1, 3, "Agriculture, forestry and fishing"],
  [5, 9, "Mining"],
  [10, 12, "Food, beverages and tobacco"],
  [13, 15, "Textiles and apparel"],
  [16, 18, "Wood, paper and printing"],
  [19, 20, "Chemicals and petroleum"],
  [21, 21, "Pharmaceuticals"],
  [22, 25, "Manufacturing (materials and metal products)"],
  [26, 26, "Electronics and computer hardware"],
  [27, 28, "Electrical equipment and machinery"],
  [29, 30, "Vehicles and transport equipment"],
  [31, 33, "Manufacturing (other)"],
  [35, 35, "Electricity and energy"],
  [36, 39, "Water, waste and recycling"],
  [41, 43, "Construction"],
  [45, 47, "Trade and retail"],
  [49, 53, "Transport, logistics and delivery"],
  [55, 56, "Hotels and food service"],
  [58, 58, "Publishing"],
  [59, 60, "Film, media and broadcasting"],
  [61, 61, "Telecommunications"],
  [62, 62, "Software and IT services"],
  [63, 63, "Internet and data services"],
  [64, 66, "Financial services"],
  [68, 68, "Real estate"],
  [69, 69, "Legal and accounting"],
  [70, 70, "Management consulting"],
  [71, 72, "Engineering and research"],
  [73, 73, "Advertising and market research"],
  [74, 75, "Professional services"],
  [77, 82, "Business support services"],
  [84, 84, "Public administration"],
  [85, 85, "Education"],
  [86, 88, "Healthcare"],
  [90, 93, "Arts, sports and recreation"],
  [94, 99, "Other services"],
];

export function industryFromNic(code: string): string {
  const div = Number(code.slice(0, 2));
  if (!Number.isFinite(div)) return "";
  return NIC_DIVISIONS.find(([a, b]) => div >= a && div <= b)?.[2] ?? "";
}

export interface DecodedIdentity {
  /** Which number this came from. */
  source: "cin" | "llpin" | "gstin" | "pan" | null;
  valid: boolean;
  /** One line explaining what we read, or what's wrong. */
  note: string;
  cin?: string;
  llpin?: string;
  gstin?: string;
  pan?: string;
  state?: string;
  incorporationYear?: number;
  companyType?: string;
  entityType?: "company" | "llp";
  listed?: boolean;
  industry?: string;
  nicCode?: string;
}

/**
 * Accepts whatever the person pastes (CIN, LLPIN, GSTIN or PAN, any case, with spaces) and returns what the
 * number itself tells us. Never invents a company name or address.
 */
export function decodeIdentity(raw: string): DecodedIdentity {
  const v = raw.replace(/[\s-]/g, "").toUpperCase();
  const llpRaw = raw.trim().toUpperCase();
  if (!v) return { source: null, valid: false, note: "" };

  if (/^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/.test(v)) {
    const check = checkCin(v);
    const nic = v.slice(1, 6);
    const st = v.slice(6, 8);
    const year = Number(v.slice(8, 12));
    const type = v.slice(12, 15);
    const industry = industryFromNic(nic);
    return {
      source: "cin",
      valid: check.status === "ok",
      note: check.status === "ok" || check.status === "warn" ? (check.note ?? "") : "",
      cin: v,
      state: CIN_STATES[st],
      incorporationYear: year,
      companyType: CIN_TYPES[type] ?? type,
      entityType: "company",
      listed: v[0] === "L",
      industry,
      nicCode: nic,
    };
  }
  if (/^[A-Z]{3}-?\d{4}$/.test(llpRaw) || /^[A-Z]{3}\d{4}$/.test(v)) {
    const llpin = `${v.slice(0, 3)}-${v.slice(3, 7)}`;
    const check = checkLlpin(llpin);
    return { source: "llpin", valid: check.status === "ok", note: "Limited liability partnership", llpin, entityType: "llp", companyType: "LLP" };
  }
  if (v.length === 15 && /^\d{2}/.test(v)) {
    const check = checkGstin(v);
    const pan = panFromGstin(v) ?? undefined;
    const entity = pan ? checkPan(pan) : null;
    return {
      source: "gstin",
      valid: check.status === "ok",
      note: check.status === "empty" ? "" : (check.note ?? ""),
      gstin: v,
      pan,
      state: GST_STATES[v.slice(0, 2)],
      entityType: pan?.[3] === "F" ? "llp" : "company",
      companyType: entity && entity.status === "ok" ? entity.note : undefined,
    };
  }
  if (v.length === 10) {
    const check = checkPan(v);
    return {
      source: "pan",
      valid: check.status === "ok",
      note: check.status === "ok" ? `PAN of a ${check.note?.toLowerCase() ?? "taxpayer"}` : check.status === "error" ? check.note : "",
      pan: v,
      entityType: v[3] === "F" ? "llp" : "company",
    };
  }
  return {
    source: null,
    valid: false,
    note: "Paste a 21-character CIN, a 15-character GSTIN, an LLPIN (AAB-1234) or a 10-character PAN.",
  };
}

/** Merges what several numbers tell us; earlier, more specific sources win. */
export function mergeIdentities(...items: DecodedIdentity[]): DecodedIdentity {
  const out: DecodedIdentity = { source: null, valid: false, note: "" };
  for (const d of items) {
    if (!d.source) continue;
    out.source ??= d.source;
    out.valid ||= d.valid;
    for (const k of ["cin", "llpin", "gstin", "pan", "state", "incorporationYear", "companyType", "entityType", "listed", "industry", "nicCode"] as const) {
      if (out[k] === undefined && d[k] !== undefined) (out as unknown as Record<string, unknown>)[k] = d[k];
    }
  }
  return out;
}

/** A company's GSTIN must carry the company's own PAN. */
export function gstinMatchesPan(gstin: string, pan: string): boolean {
  const p = panFromGstin(gstin);
  return !p || !pan || p === pan.trim().toUpperCase();
}

/** "Acme Technologies Private Limited" style checks: the legal suffix should match the CIN's company type. */
export function nameSuffixHint(name: string, companyType?: string): string | null {
  const n = name.trim().toLowerCase();
  if (!n || !companyType) return null;
  const isPvt = /\b(private|pvt\.?)\s+(limited|ltd\.?)$/.test(n);
  const isLtd = /\b(limited|ltd\.?)$/.test(n);
  const isLlp = /\bllp$/.test(n);
  if (companyType.startsWith("Private") && !isPvt) return "A private company's name must end with “Private Limited”.";
  if (companyType === "One Person Company" && !/\(opc\)\s+(private|pvt\.?)\s+(limited|ltd\.?)$/.test(n) && !isPvt) {
    return "A One Person Company's name ends with “(OPC) Private Limited”.";
  }
  if (companyType.startsWith("Public") && (!isLtd || isPvt)) return "A public company's name must end with “Limited”.";
  if (companyType === "LLP" && !isLlp) return "An LLP's name must end with “LLP”.";
  return null;
}
