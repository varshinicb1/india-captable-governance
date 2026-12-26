import { statutoryDeadlines } from "@/lib/filings/statutory-calendar";

/** The app's own usual dates for the annual filings of one financial year, by the year it ended in. */
export function calendarDates(endYear: number) {
  const find = (key: string, entity: "private" | "opc") =>
    statutoryDeadlines(`${endYear}-04-01`, `${endYear}-12-31`, { gst: false, payroll: false, entity }).find((d) => d.key === `${key}-${endYear}`)!.dueDate;
  return { aoc4: find("aoc4", "private"), mgt7: find("mgt7", "private"), opcAoc4: find("aoc4", "opc") };
}
