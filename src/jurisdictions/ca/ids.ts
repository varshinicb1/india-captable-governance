import type { IdCheck } from "../types";

/** Canadian identifier checks. Format checks only: a pass never means the number is registered. */

export function luhnOk(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

const clean = (v: string) => v.trim().toUpperCase().replace(/[\s-]+/g, "");

/** CRA Business Number: 9 digits. The check digit is believed to be Luhn; a mismatch only warns (not published). */
export function checkBn(raw: string): IdCheck {
  const v = clean(raw);
  if (!v) return { status: "empty" };
  if (!/^\d{9}$/.test(v)) return { status: "error", note: "A Business Number is 9 digits, e.g. 123456782." };
  if (!luhnOk(v)) return { status: "warn", note: "Check digit looks wrong. Copy the number from a CRA letter or My Business Account." };
  return { status: "ok" };
}

/** GST/HST account: BN + "RT" + 4-digit reference, e.g. 123456782 RT0001. */
export function checkGstHst(raw: string): IdCheck {
  const v = clean(raw);
  if (!v) return { status: "empty" };
  const m = /^(\d{9})RT(\d{4})$/.exec(v);
  if (!m) return { status: "error", note: "A GST/HST number is the 9-digit BN, then RT and 4 digits, e.g. 123456782 RT0001." };
  return checkBn(m[1]!).status === "warn" ? { status: "warn", note: "BN check digit looks wrong." } : { status: "ok" };
}

/** Quebec QST registration number: 10 digits + TQ + 4 digits. */
export function checkQst(raw: string): IdCheck {
  const v = clean(raw);
  if (!v) return { status: "empty" };
  return /^\d{10}TQ\d{4}$/.test(v) ? { status: "ok" } : { status: "error", note: "A QST number looks like 1234567890 TQ 0001." };
}

/**
 * Corporations Canada corporation number: 7 digits and a check digit ("1234567-8"; older numbers have 6 digits).
 * The check-digit method is not published, so anything else only warns.
 */
export function checkCbcaNumber(raw: string): IdCheck {
  const v = raw.trim();
  if (!v) return { status: "empty" };
  return /^\d{6,7}-?\d$/.test(v) ? { status: "ok" } : { status: "warn", note: "Federal corporation numbers usually look like 1234567-8. Check your certificate of incorporation." };
}

/** Social Insurance Number: 9 digits, Luhn check. Starts with 9: temporary resident (has an expiry date). */
export function checkSin(raw: string): IdCheck {
  const v = clean(raw);
  if (!v) return { status: "empty" };
  if (!/^\d{9}$/.test(v)) return { status: "error", note: "A SIN is 9 digits." };
  if (!luhnOk(v)) return { status: "error", note: "This SIN fails its check digit." };
  if (v.startsWith("0") || v.startsWith("8")) return { status: "warn", note: "SINs are not normally issued starting with 0 or 8. Check the card or letter." };
  if (v.startsWith("9")) return { status: "warn", note: "SINs starting with 9 are issued to temporary residents and expire. Record the expiry date." };
  return { status: "ok" };
}

/** Canadian postal code A1A 1A1 (no D, F, I, O, Q, U; W and Z never first). */
export const POSTAL_CODE_PATTERN = "^[ABCEGHJ-NPRSTVXY]\\d[ABCEGHJ-NPRSTV-Z] ?\\d[ABCEGHJ-NPRSTV-Z]\\d$";
