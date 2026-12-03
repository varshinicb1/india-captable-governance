/** Pure ISO-date helpers for the UK pack (UTC, no time of day, no Date.now()). */

const pad = (n: number) => String(n).padStart(2, "0");

export function parse(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split("-").map(Number);
  return { y: y!, m: m!, d: d! };
}

export function iso(y: number, m: number, d: number): string {
  // Normalise through Date.UTC so month/day overflow rolls over correctly.
  const t = new Date(Date.UTC(y, m - 1, d));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function lastDayOfMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function isLastDayOfMonth(date: string): boolean {
  const { y, m, d } = parse(date);
  return d === lastDayOfMonth(y, m);
}

export function addDays(date: string, days: number): string {
  const { y, m, d } = parse(date);
  return iso(y, m, d + days);
}

/**
 * Add calendar months, "corresponding date" style: same day number, or the month's last day when that day does not
 * exist (31 Jan + 1 month = 28/29 Feb). Used for "within one month" periods (SH01).
 */
export function addMonths(date: string, months: number): string {
  const { y, m, d } = parse(date);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return iso(ny, nm, Math.min(d, lastDayOfMonth(ny, nm)));
}

/**
 * Add calendar months, Companies Act 2006 s.443 style: as addMonths, but when the start date is the last day of a
 * month the result is the last day of the target month (30 June + 9 months = 31 March). HMRC's "9 months and 1 day"
 * and Companies House accounts deadlines follow this (30 June year end: accounts by 31 March, tax by 1 April).
 */
export function addMonthsEom(date: string, months: number): string {
  const r = addMonths(date, months);
  if (!isLastDayOfMonth(date)) return r;
  const { y, m } = parse(r);
  return iso(y, m, lastDayOfMonth(y, m));
}

/** Whole calendar months from `a` to `b` (b >= a), counting a month only once the corresponding date is reached. */
export function monthsBetween(a: string, b: string): number {
  let n = 0;
  while (addMonths(a, n + 1) <= b) n++;
  return n;
}

export function daysBetween(a: string, b: string): number {
  const pa = parse(a);
  const pb = parse(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86_400_000);
}

/** UK tax year (6 April to 5 April) a date falls in, named by its starting calendar year. */
export function taxYearStart(date: string): number {
  const { y } = parse(date);
  return date >= `${y}-04-06` ? y : y - 1;
}
