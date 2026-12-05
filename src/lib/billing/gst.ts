/**
 * GST helpers for SaaS tax invoices: GSTIN validation (format and check digit),
 * place of supply, CGST/SGST vs IGST split, invoice numbering, and proration.
 * Pure functions, all money in integer paise.
 */

export const GST_RATE_BPS = 1800; // 18%, expressed in basis points to avoid float maths

/** GST state codes (first two digits of a GSTIN). */
export const GST_STATES: Record<string, string> = {
  "01": "Jammu and Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman and Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh",
  "38": "Ladakh",
  "97": "Other Territory",
};

export function isStateCode(code: unknown): code is string {
  return typeof code === "string" && Object.prototype.hasOwnProperty.call(GST_STATES, code);
}

const GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** GSTIN check digit (Luhn mod 36 variant used by GSTN). */
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const value = GSTIN_CHARS.indexOf(first14[i]!);
    if (value < 0) return "";
    const product = value * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GSTIN_CHARS[(36 - (sum % 36)) % 36]!;
}

export type GstinResult = { ok: true; gstin: string; stateCode: string } | { ok: false; error: string };

export function validateGstin(raw: string): GstinResult {
  const gstin = raw.trim().toUpperCase();
  if (!GSTIN_PATTERN.test(gstin)) {
    return { ok: false, error: "Enter a 15-character GSTIN, for example 29ABCDE1234F1Z5." };
  }
  const stateCode = gstin.slice(0, 2);
  if (!isStateCode(stateCode)) return { ok: false, error: "The first two digits of the GSTIN are not a valid state code." };
  if (gstinCheckChar(gstin.slice(0, 14)) !== gstin[14]) {
    return { ok: false, error: "This GSTIN's check digit doesn't match. Please check it for typos." };
  }
  return { ok: true, gstin, stateCode };
}

export interface TaxBreakdown {
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
  intraState: boolean;
}

/** GST on top of a pre-tax amount. Intra-state supplies split equally into CGST and SGST. */
export function taxOnTop(taxablePaise: number, supplierState: string, placeOfSupply: string, gstRegistered = true): TaxBreakdown {
  const intraState = supplierState === placeOfSupply;
  if (!gstRegistered) return splitTax(taxablePaise, 0, intraState);
  const tax = Math.round((taxablePaise * GST_RATE_BPS) / 10_000);
  return splitTax(taxablePaise, tax, intraState);
}

/** Splits a GST-inclusive amount (what the customer was charged) back into taxable value and tax. */
export function taxFromInclusive(totalPaise: number, supplierState: string, placeOfSupply: string, gstRegistered = true): TaxBreakdown {
  const intraState = supplierState === placeOfSupply;
  // A seller that is not registered under GST must not collect it (CGST Act s.32): all of it is the price.
  if (!gstRegistered) return splitTax(totalPaise, 0, intraState);
  const taxable = Math.round((totalPaise * 10_000) / (10_000 + GST_RATE_BPS));
  return splitTax(taxable, totalPaise - taxable, intraState);
}

function splitTax(taxablePaise: number, taxPaise: number, intraState: boolean): TaxBreakdown {
  if (!intraState) {
    return { taxablePaise, cgstPaise: 0, sgstPaise: 0, igstPaise: taxPaise, totalPaise: taxablePaise + taxPaise, intraState };
  }
  const cgst = Math.floor(taxPaise / 2);
  const sgst = taxPaise - cgst;
  return { taxablePaise, cgstPaise: cgst, sgstPaise: sgst, igstPaise: 0, totalPaise: taxablePaise + taxPaise, intraState };
}

/** Indian financial year label for a date, e.g. 2026-12-02 → "2026-27". */
export function financialYear(date: Date): string {
  // Use IST so an invoice at 00:30 IST on 1 April falls in the new year.
  const ist = new Date(date.getTime() + 330 * 60_000);
  const y = ist.getUTCFullYear();
  const start = ist.getUTCMonth() >= 3 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/**
 * GST invoice numbers must be unique per financial year, consecutive, and at most
 * 16 characters using letters, digits, "-" and "/". Example: "SL/2627/000042".
 */
export function formatDocumentNumber(prefix: string, fy: string, seq: number): string {
  const fyShort = fy.slice(2, 4) + fy.slice(5, 7);
  const value = `${prefix}/${fyShort}/${String(seq).padStart(6, "0")}`;
  if (value.length > 16 || !/^[A-Za-z0-9/-]+$/.test(value)) {
    throw new Error(`Document number ${value} breaks the GST format rules`);
  }
  return value;
}

/**
 * Unused value of a paid period, rounded down to the paisa, for an immediate plan
 * change. Uses whole seconds so it is stable across retries of the same event.
 */
export function unusedValuePaise(paidPaise: number, periodStart: Date, periodEnd: Date, at: Date): number {
  const total = periodEnd.getTime() - periodStart.getTime();
  if (total <= 0 || paidPaise <= 0) return 0;
  const remaining = Math.min(Math.max(periodEnd.getTime() - at.getTime(), 0), total);
  return Math.floor((paidPaise * remaining) / total);
}

export function formatInr(paise: number): string {
  const rupees = paise / 100;
  return `₹${rupees.toLocaleString("en-IN", { minimumFractionDigits: rupees % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
}

export function formatInrExact(paise: number): string {
  return `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
