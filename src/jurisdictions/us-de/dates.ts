/**
 * Date helpers for US deadlines. Pure: dates are ISO strings in, ISO strings out, computed in UTC so the result
 * never depends on the server's time zone.
 *
 * Federal legal public holidays follow 5 U.S.C. 6103, with the usual observed-day shift (a Saturday holiday is
 * observed on the Friday before, a Sunday holiday on the Monday after). IRS deadlines also roll past District of
 * Columbia legal holidays (IRC 7503), which adds DC Emancipation Day (16 April).
 */

const DAY = 86_400_000;

export function parseIso(d: string): Date {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, day!));
}

export function toIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  return toIso(new Date(parseIso(iso).getTime() + days * DAY));
}

/** Add calendar months, clamping to the last day of the month (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(iso: string, months: number): string {
  const d = parseIso(iso);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + months;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return toIso(new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last))));
}

export function daysBetween(fromIso: string, toIsoDate: string): number {
  return Math.round((parseIso(toIsoDate).getTime() - parseIso(fromIso).getTime()) / DAY);
}

const ymd = (y: number, m: number, d: number) => toIso(new Date(Date.UTC(y, m - 1, d)));

/** The n-th given weekday (0 = Sunday) of a month; n = -1 for the last one. */
function nthWeekday(y: number, m: number, weekday: number, n: number): string {
  if (n > 0) {
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    return ymd(y, m, 1 + ((weekday - first + 7) % 7) + (n - 1) * 7);
  }
  const lastDate = new Date(Date.UTC(y, m, 0));
  const back = (lastDate.getUTCDay() - weekday + 7) % 7;
  return ymd(y, m, lastDate.getUTCDate() - back);
}

function observed(iso: string): string {
  const wd = parseIso(iso).getUTCDay();
  if (wd === 6) return addDays(iso, -1);
  if (wd === 0) return addDays(iso, 1);
  return iso;
}

/** Observed federal legal public holidays for a calendar year (5 U.S.C. 6103). */
export function federalHolidays(year: number, opts: { dcEmancipationDay?: boolean } = {}): Set<string> {
  const fixed = [ymd(year, 1, 1), ymd(year, 6, 19), ymd(year, 7, 4), ymd(year, 11, 11), ymd(year, 12, 25)];
  if (opts.dcEmancipationDay) fixed.push(ymd(year, 4, 16));
  const out = new Set<string>(fixed.map(observed));
  // New Year's Day of the next year observed on 31 December when 1 January is a Saturday.
  const nextNewYear = observed(ymd(year + 1, 1, 1));
  if (nextNewYear.startsWith(`${year}-`)) out.add(nextNewYear);
  out.add(nthWeekday(year, 1, 1, 3)); // Birthday of Martin Luther King, Jr.
  out.add(nthWeekday(year, 2, 1, 3)); // Washington's Birthday
  out.add(nthWeekday(year, 5, 1, -1)); // Memorial Day
  out.add(nthWeekday(year, 9, 1, 1)); // Labor Day
  out.add(nthWeekday(year, 10, 1, 2)); // Columbus Day
  out.add(nthWeekday(year, 11, 4, 4)); // Thanksgiving Day
  return out;
}

export function isBusinessDay(iso: string, opts: { dcEmancipationDay?: boolean } = {}): boolean {
  const wd = parseIso(iso).getUTCDay();
  if (wd === 0 || wd === 6) return false;
  return !federalHolidays(Number(iso.slice(0, 4)), opts).has(iso);
}

/** Same day if it is a business day, else the next one. */
export function rollForward(iso: string, opts: { dcEmancipationDay?: boolean } = {}): string {
  let d = iso;
  while (!isBusinessDay(d, opts)) d = addDays(d, 1);
  return d;
}

/** IRS rule: a deadline on a Saturday, Sunday or legal holiday (federal or DC) moves to the next business day. */
export const irsDue = (iso: string) => rollForward(iso, { dcEmancipationDay: true });
/** SEC Rule 503(a)(1): a Form D due on a Saturday, Sunday or federal holiday moves to the next business day. */
export const secDue = (iso: string) => rollForward(iso);
