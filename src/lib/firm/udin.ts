/**
 * UDIN (Unique Document Identification Number) checks for certificates a firm signs. Pure, no I/O.
 *
 * ICAI (chartered accountants): 18 characters, 2-digit year + 6-digit membership number + 10 letters/digits.
 * ICSI (company secretaries): 17 characters, A or F + 6-digit membership number + 10 letters/digits.
 * Shape checks only; the institute's portal remains the source of truth.
 */

export type UdinBody = "icai" | "icsi" | "icmai" | "other";

export interface UdinCheck {
  ok: boolean;
  udin: string;
  body: UdinBody;
  problem: string | null;
}

const ICAI = /^(\d{2})(\d{6})[A-Z0-9]{10}$/;
const ICSI = /^([AF])(\d{6})[A-Z0-9]{10}$/;

export function normaliseUdin(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]/g, "");
}

export function checkUdin(raw: string, body: UdinBody, membershipNo?: string | null): UdinCheck {
  const udin = normaliseUdin(raw);
  const member = (membershipNo ?? "").replace(/\D/g, "");
  const fail = (problem: string): UdinCheck => ({ ok: false, udin, body, problem });
  if (!udin) return fail("Enter the UDIN");
  if (body === "icai") {
    const m = ICAI.exec(udin);
    if (!m) return fail("An ICAI UDIN has 18 characters: year, 6-digit membership number, then 10 letters or digits");
    if (member && m[2] !== member.padStart(6, "0").slice(-6)) return fail("The membership number inside this UDIN doesn't match");
  } else if (body === "icsi") {
    const m = ICSI.exec(udin);
    if (!m) return fail("An ICSI UDIN has 17 characters: A or F, 6-digit membership number, then 10 letters or digits");
    if (member && m[2] !== member.padStart(6, "0").slice(-6)) return fail("The membership number inside this UDIN doesn't match");
  } else if (!/^[A-Z0-9]{10,24}$/.test(udin)) {
    return fail("Use letters and digits only");
  }
  return { ok: true, udin, body, problem: null };
}

export const CERTIFICATE_TYPES = [
  "Net worth certificate",
  "Valuation report",
  "FEMA / FC-GPR certificate",
  "Share capital certificate",
  "Statutory audit report",
  "Tax audit report",
  "Secretarial audit report",
  "Annual return certification (MGT-8)",
  "Turnover certificate",
  "Utilisation certificate",
  "Other certificate",
] as const;
