/** Pure ISO-date helpers for the Canada pack (UTC calendar dates, no time zones, no Date.now()). */

const pad = (n: number) => String(n).padStart(2, "0");
export const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

export function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split("-").map(Number);
  return [y!, m!, d!];
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = parts(date);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export function isMonthEnd(date: string): boolean {
  const [y, m, d] = parts(date);
  return d === daysInMonth(y, m);
}

/**
 * `date` plus `months`. A month-end date stays a month-end (Dec 31 + 6 = Jun 30, Sep 30 + 6 = Mar 31), the way
 * the CRA reads "within six months after the end of the year"; other days keep their day number, clamped.
 */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = parts(date);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = daysInMonth(ny, nm);
  return iso(ny, nm, isMonthEnd(date) ? last : Math.min(d, last));
}

export function lastDayOfFebruary(year: number): string {
  return iso(year, 2, daysInMonth(year, 2));
}

/** Anniversary of `date` in `year` (Feb 29 falls back to Feb 28). */
export function anniversary(date: string, year: number): string {
  const [, m, d] = parts(date);
  return iso(year, m, Math.min(d, daysInMonth(year, m)));
}

/** Financial year ends between two years, for a financial year starting on month/day. */
export function yearEnds(fromYear: number, toYear: number, start: { month: number; day: number }): string[] {
  const out: string[] = [];
  for (let y = fromYear; y <= toYear; y++) out.push(addDays(iso(y, start.month, start.day), -1));
  return out;
}
