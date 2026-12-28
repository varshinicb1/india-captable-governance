/** How Books shows MyCA's figures and dates. Paise are kept when there are any: nothing is rounded. Safe in the browser. */

export const rupees = (n: number): string =>
  `${n < 0 ? "−" : ""}₹${Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

export const day = (iso: string, year = false): string => {
  const at = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(at.getTime()) ? "" : at.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
};

/** Today in India, the way MyCA writes dates. */
export const todayIso = (now = new Date()): string => new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** The first day of the financial year a date falls in. */
export const yearStart = (iso: string): string => `${Number(iso.slice(0, 4)) - (iso.slice(5, 7) < "04" ? 1 : 0)}-04-01`;

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
