/**
 * Format checks for the Indian registration numbers that belong on a company letterhead.
 * Pure functions; safe for server, browser and tests.
 */

export type IdCheck =
  | { status: "empty" }
  | { status: "ok"; note?: string }
  | { status: "warn"; note: string }
  | { status: "error"; note: string };

const GST_STATES: Record<string, string> = {
  "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh",
  "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh",
  "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur",
  "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal",
  "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
  "26": "Dadra & Nagar Haveli and Daman & Diu", "27": "Maharashtra", "28": "Andhra Pradesh (old)",
  "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu",
  "34": "Puducherry", "35": "Andaman & Nicobar", "36": "Telangana", "37": "Andhra Pradesh",
  "38": "Ladakh", "97": "Other Territory", "99": "Centre Jurisdiction",
};

const CIN_STATES: Record<string, string> = {
  AN: "Andaman & Nicobar", AP: "Andhra Pradesh", AR: "Arunachal Pradesh", AS: "Assam", BR: "Bihar",
  CH: "Chandigarh", CT: "Chhattisgarh", DL: "Delhi", DN: "Dadra & Nagar Haveli", DD: "Daman & Diu", GA: "Goa",
  GJ: "Gujarat", HP: "Himachal Pradesh", HR: "Haryana", JH: "Jharkhand", JK: "Jammu & Kashmir",
  KA: "Karnataka", KL: "Kerala", LA: "Ladakh", LD: "Lakshadweep", MH: "Maharashtra", ML: "Meghalaya",
  MN: "Manipur", MP: "Madhya Pradesh", MZ: "Mizoram", NL: "Nagaland", OR: "Odisha", PB: "Punjab",
  PY: "Puducherry", RJ: "Rajasthan", SK: "Sikkim", TG: "Telangana", TS: "Telangana", TN: "Tamil Nadu", TR: "Tripura",
  UP: "Uttar Pradesh", UR: "Uttarakhand", WB: "West Bengal",
};

const CIN_TYPES: Record<string, string> = {
  PTC: "Private company",
  PLC: "Public company",
  OPC: "One Person Company",
  FTC: "Subsidiary of a foreign company",
  FLC: "Public subsidiary of a foreign company",
  GOI: "Government of India company",
  SGC: "State Government company",
  NPL: "Section 8 (not-for-profit) company",
  GAP: "Public company with guarantee",
  GAT: "Private company with guarantee",
  ULL: "Public unlimited company",
  ULT: "Private unlimited company",
};

const GST_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function gstinCheckDigit(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const value = GST_CHARS.indexOf(first14[i]!);
    const product = value * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GST_CHARS[(36 - (sum % 36)) % 36]!;
}

export function checkGstin(raw: string): IdCheck {
  const v = raw.trim().toUpperCase();
  if (!v) return { status: "empty" };
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v)) {
    return { status: "error", note: "GSTIN is 15 characters: 2-digit state code, PAN, entity number, Z, check digit." };
  }
  const state = GST_STATES[v.slice(0, 2)];
  if (!state) return { status: "error", note: `State code ${v.slice(0, 2)} is not a GST state.` };
  if (gstinCheckDigit(v.slice(0, 14)) !== v[14]) {
    return { status: "warn", note: `${state}. The last character doesn't match the GST check digit; please re-check.` };
  }
  return { status: "ok", note: state };
}

export function panFromGstin(gstin: string): string | null {
  const v = gstin.trim().toUpperCase();
  return /^\d{2}[A-Z]{5}\d{4}[A-Z]/.test(v) ? v.slice(2, 12) : null;
}

export function checkCin(raw: string): IdCheck {
  const v = raw.trim().toUpperCase();
  if (!v) return { status: "empty" };
  const m = /^([LU])(\d{5})([A-Z]{2})(\d{4})([A-Z]{3})(\d{6})$/.exec(v);
  if (!m) return { status: "error", note: "CIN is 21 characters, like U62013KA2026PTC198421." };
  const [, listing, , st, year, type] = m;
  const yr = Number(year);
  if (yr < 1850 || yr > new Date().getFullYear() + 1) return { status: "warn", note: `Year ${year} looks wrong.` };
  const parts = [
    CIN_TYPES[type!] ?? `Type ${type}`,
    listing === "L" ? "listed" : "unlisted",
    CIN_STATES[st!] ?? st,
    `incorporated ${year}`,
  ];
  return { status: CIN_TYPES[type!] && CIN_STATES[st!] ? "ok" : "warn", note: parts.join(" · ") };
}

export function checkLlpin(raw: string): IdCheck {
  const v = raw.trim().toUpperCase();
  if (!v) return { status: "empty" };
  return /^[A-Z]{3}-\d{4}$/.test(v) ? { status: "ok", note: "LLP" } : { status: "error", note: "LLPIN looks like AAB-1234." };
}

export function checkPan(raw: string): IdCheck {
  const v = raw.trim().toUpperCase();
  if (!v) return { status: "empty" };
  if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(v)) return { status: "error", note: "PAN is 10 characters, like AABCM1234F." };
  const kinds: Record<string, string> = { C: "Company", F: "Firm / LLP", P: "Individual", H: "HUF", T: "Trust", A: "AOP", B: "BOI", G: "Government", L: "Local authority", J: "Artificial juridical person" };
  return { status: "ok", note: kinds[v[3]!] ?? undefined };
}

export function checkTan(raw: string): IdCheck {
  const v = raw.trim().toUpperCase();
  if (!v) return { status: "empty" };
  return /^[A-Z]{4}\d{5}[A-Z]$/.test(v) ? { status: "ok" } : { status: "error", note: "TAN is 10 characters, like BLRM12345F." };
}

export function checkUdyam(raw: string): IdCheck {
  const v = raw.trim().toUpperCase();
  if (!v) return { status: "empty" };
  return /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/.test(v)
    ? { status: "ok", note: "MSME registered" }
    : { status: "error", note: "Udyam number looks like UDYAM-KA-03-0012345." };
}

export function checkIec(raw: string): IdCheck {
  const v = raw.trim().toUpperCase();
  if (!v) return { status: "empty" };
  return /^[A-Z0-9]{10}$/.test(v) ? { status: "ok", note: "Import Export Code" } : { status: "error", note: "IEC is 10 characters." };
}

export interface ComplianceItem {
  label: string;
  done: boolean;
}

/**
 * Section 12(3)(c) of the Companies Act, 2013: every company must print its name,
 * registered office address, CIN, telephone number, email and website (if any)
 * on its letterheads and letters.
 */
export function section12Checklist(input: {
  companyName: string;
  registeredAddress: string;
  cin: string;
  llpin?: string;
  phone: string;
  email: string;
  website: string;
  isLlp?: boolean;
}): ComplianceItem[] {
  return [
    { label: "Company name", done: input.companyName.trim().length > 1 },
    { label: "Registered office address", done: input.registeredAddress.trim().length > 8 },
    input.isLlp
      ? { label: "LLPIN", done: checkLlpin(input.llpin ?? "").status === "ok" }
      : { label: "CIN", done: checkCin(input.cin).status === "ok" || checkCin(input.cin).status === "warn" },
    { label: "Telephone", done: input.phone.replace(/\D/g, "").length >= 8 },
    { label: "Email", done: /.+@.+\..+/.test(input.email) },
    { label: "Website", done: input.website.trim().length > 3 },
  ];
}
