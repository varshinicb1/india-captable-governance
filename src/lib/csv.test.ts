import { describe, expect, it } from "vitest";
import { csvCell } from "./csv";
import { toCsv as registerCsv } from "@/lib/registers/registers";
import { toCsv as exportCsv } from "@/lib/security/company-export";
import { toCsv as reportCsv } from "@/lib/firm/automations";

describe("CSV cells", () => {
  it("text that a spreadsheet would run is kept as text", () => {
    for (const v of ["=1+1", "+1+1", "-1+cmd|' /C calc'!A0", "@SUM(A1)", "\t=1", "\r=1"]) expect(csvCell(v).replace(/^"/, "").startsWith("'")).toBe(true);
  });
  it("numbers, dates and ordinary text are untouched", () => {
    expect([csvCell(-5), csvCell("-12.50"), csvCell("2026-12-31"), csvCell("Asha"), csvCell(null), csvCell(0)]).toEqual(["-5", "-12.50", "2026-12-31", "Asha", "", "0"]);
  });
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell('A, "B"')).toBe('"A, ""B"""');
    expect(csvCell("a\r\nb")).toBe('"a\r\nb"');
  });
  it("every export uses it", () => {
    const bad = "-1+1";
    expect(registerCsv(["Name"], [["=1+1"]])).toContain("'=1+1");
    expect(registerCsv(["Name"], [[bad]])).toContain(`'${bad}`);
    expect(exportCsv([{ name: bad }])).toContain(`'${bad}`);
    expect(reportCsv([[bad]])).toContain(`'${bad}`);
  });
});
