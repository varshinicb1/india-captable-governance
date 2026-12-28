/**
 * One CSV cell. Names and notes come from other people, and a spreadsheet runs a cell that starts with
 * = + - @, a tab or a carriage return, so those are kept as text with a leading apostrophe. Plain negative
 * numbers are left alone.
 */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
