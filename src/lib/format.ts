const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const fmtNum = (n: number) => inr.format(Math.round(n));
export const fmtInr = (n: number) => `₹${inr.format(Math.round(n))}`;
export const fmtInr2 = (n: number) => `₹${inr2.format(n)}`;
export const fmtPct = (n: number, dp = 2) => `${n.toFixed(dp)}%`;

/** A calendar date as Indians read it: "27 Nov 2026". Leaves anything that isn't an ISO date as it is. */
export function fmtDay(iso: string | null | undefined): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!)).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Compact Indian units: ₹1.25 Cr, ₹40 L */
export function fmtInrCompact(n: number): string {
  const a = Math.abs(n);
  const s = n < 0 ? "-" : "";
  if (a >= 1e7) return `${s}₹${+(a / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${s}₹${+(a / 1e5).toFixed(2)} L`;
  return `${s}₹${inr.format(a)}`;
}

export const KIND_LABEL: Record<string, string> = {
  equity: "Equity shares",
  ccps: "CCPS",
  ccd: "CCD",
  isafe: "iSAFE-style note",
  esop_pool: "ESOP pool (unallocated)",
  esop_grant: "ESOP grant",
  phantom: "Phantom units",
  rev_share: "Revenue-share",
  warrant: "Share warrant",
  sar: "SARs (cash-settled)",
};

export const HOLDER_TYPE_LABEL: Record<string, string> = {
  founder: "Founder",
  investor: "Investor",
  employee: "Employee",
  advisor: "Advisor",
  pool: "ESOP Pool",
};
