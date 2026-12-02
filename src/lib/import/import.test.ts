import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv";
import { analyseGrid, classifySecurity, matchField, parseDate, parseImportFile, parseNumber, parseResident } from "./normalize";
import { readXlsx, writeXlsxForTest } from "./xlsx";

const buf = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;

describe("value parsing", () => {
  it("reads Indian number formats and units", () => {
    expect(parseNumber("12,00,000")).toBe(1_200_000);
    expect(parseNumber("₹ 1.5 Cr")).toBe(15_000_000);
    expect(parseNumber("40 L")).toBe(4_000_000);
    expect(parseNumber("Rs. 2,500")).toBe(2500);
    expect(parseNumber("(500)")).toBe(-500);
    expect(parseNumber("-")).toBeNull();
    expect(parseNumber("12%")).toBeNull();
    expect(Number.isNaN(parseNumber("abc"))).toBe(true);
  });

  it("reads dates day-first, as Indian registers write them", () => {
    expect(parseDate("05/04/2024")).toBe("2024-04-05");
    expect(parseDate("2024-04-05")).toBe("2024-04-05");
    expect(parseDate("5-Apr-24")).toBe("2024-04-05");
    expect(parseDate("April 5, 2024")).toBe("2024-04-05");
    expect(parseDate("04/25/2024")).toBe("2024-04-25");
    expect(parseDate("45387")).toBe("2024-04-05");
    expect(parseDate("31/02/2024")).toBe("invalid");
    expect(parseDate("")).toBeNull();
  });

  it("classifies free-text security classes", () => {
    expect(classifySecurity("Equity Shares")).toBe("equity");
    expect(classifySecurity("Series A CCPS")).toBe("ccps");
    expect(classifySecurity("0.001% Seed Preference")).toBe("ccps");
    expect(classifySecurity("ESOP Pool")).toBe("esop_pool");
    expect(classifySecurity("Options")).toBe("esop_grant");
    expect(classifySecurity("CCD 2024")).toBe("ccd");
    expect(classifySecurity("iSAFE")).toBe("isafe");
    expect(classifySecurity("Phantom units")).toBe("phantom");
  });

  it("maps common export headers", () => {
    expect(matchField("Name of the Member")).toBe("holder");
    expect(matchField("No. of Shares held")).toBe("shares");
    expect(matchField("Date of Allotment")).toBe("issueDate");
    expect(matchField("Investor Type")).toBe("holderType");
    expect(matchField("Exercise Price (₹)")).toBe("strikeInr");
    expect(matchField("% Fully Diluted")).toBe("ignore");
    expect(matchField("PAN No.")).toBe("pan");
  });

  it("derives residency from status or country", () => {
    expect(parseResident("Non-Resident", null)).toBe("non_resident");
    expect(parseResident(null, "Singapore")).toBe("non_resident");
    expect(parseResident(null, "India")).toBe("resident");
    expect(parseResident(null, null)).toBe("unknown");
  });
});

describe("analyseGrid", () => {
  it("imports a long-format cap table with a title row above the header", () => {
    const csv = `Acme Pvt Ltd - Cap table as on 31 Mar 2026,,,,,
Shareholder Name,Class,No. of shares,Price per share,Date of allotment,Country
Asha Rao,Equity,"40,00,000",,01/04/2021,India
Peak Ventures Fund I,Series A CCPS,"5,00,000",200,15/11/2026,Singapore
ESOP Pool,ESOP Pool,"3,00,000",,,
Total,,"48,00,000",,,`;
    const p = analyseGrid(parseCsv(csv));
    expect(p.headerRow).toBe(2);
    expect(p.rows).toHaveLength(3);
    const [founder, vc, pool] = p.rows;
    expect(founder).toMatchObject({ holder: "Asha Rao", kind: "equity", holderType: "founder", shares: 4_000_000, issueDate: "2021-04-01", residentStatus: "resident" });
    expect(vc).toMatchObject({ kind: "ccps", series: "Series A CCPS", holderType: "investor", investedInr: 100_000_000, residentStatus: "non_resident", category: "body_corporate" });
    expect(pool).toMatchObject({ kind: "esop_pool", holderType: "pool", vestedShares: 0 });
    expect(p.skipped).toEqual([{ line: 6, reason: "Total row" }]);
    expect(p.totals.errorRows).toBe(0);
  });

  it("splits a wide founder spreadsheet into one row per class", () => {
    const grid = [
      ["Stakeholder", "Equity Shares", "Seed CCPS", "Options", "Amount invested", "Total", "% FD"],
      ["Rohan", "1000000", "", "", "", "1000000", "50%"],
      ["Angel Syndicate LLP", "", "200000", "", "50 L", "200000", "10%"],
      ["Priya (Eng)", "", "", "50000", "", "50000", "2.5%"],
    ];
    const p = analyseGrid(grid);
    expect(p.layout).toBe("wide");
    expect(p.rows.map((r) => [r.holder, r.kind, r.shares])).toEqual([
      ["Rohan", "equity", 1_000_000],
      ["Angel Syndicate LLP", "ccps", 200_000],
      ["Priya (Eng)", "esop_grant", 50_000],
    ]);
    expect(p.rows[1]!.investedInr).toBe(5_000_000);
    expect(p.rows[1]!.pricePerShare).toBe(25);
    expect(p.rows[2]!.holderType).toBe("employee");
  });

  it("reads an ESOP grant register without a class column", () => {
    const grid = [
      ["Grantee", "Options granted", "Vested options", "Exercise price", "Grant date"],
      ["Kiran", "20,000", "5,000", "10", "15-Jan-2025"],
    ];
    const p = analyseGrid(grid);
    expect(p.rows[0]).toMatchObject({ kind: "esop_grant", shares: 20_000, vestedShares: 5_000, strikeInr: 10, issueDate: "2025-01-15" });
  });

  it("flags rows that can't be imported", () => {
    const grid = [
      ["Name", "Class", "Shares", "PAN"],
      ["Bad Row", "Equity", "lots", "ABCDE1234F"],
      ["Note Holder", "CCD", "", ""],
      ["Bad PAN", "Equity", "100", "XYZ"],
    ];
    const p = analyseGrid(grid);
    expect(p.rows[0]!.errors[0]).toMatch(/isn't a number/);
    expect(p.rows[1]!.errors[0]).toMatch(/principal/);
    expect(p.rows[2]!.warnings.join(" ")).toMatch(/PAN/);
    expect(p.totals.errorRows).toBe(2);
  });

  it("lets the person override a column mapping", () => {
    const grid = [
      ["Who", "Holding", "Kind"],
      ["Asha", "100", "Equity"],
    ];
    const auto = analyseGrid(grid);
    expect(auto.columns[0]!.field).toBeNull();
    const fixed = analyseGrid(grid, { format: "csv" }, { 0: "holder" });
    expect(fixed.rows[0]).toMatchObject({ holder: "Asha", shares: 100, kind: "equity" });
  });
});

describe("xlsx reader", () => {
  it("round-trips a stored workbook with shared strings and date cells", async () => {
    const bytes = writeXlsxForTest(
      [
        ["Name of Member", "Class of shares", "No. of shares held", "Date of allotment"],
        ["Meera & Co", "Equity", 2500, 45387],
      ],
      { dateCols: [3] },
    );
    const sheets = await readXlsx(bytes);
    expect(sheets[0]!.name).toBe("Cap Table");
    expect(sheets[0]!.rows[1]).toEqual(["Meera & Co", "Equity", "2500", "2024-04-05"]);
    const preview = await parseImportFile("cap.xlsx", bytes.buffer as ArrayBuffer);
    expect(preview.format).toBe("xlsx");
    expect(preview.rows[0]).toMatchObject({ holder: "Meera & Co", shares: 2500, issueDate: "2024-04-05" });
  });

  it("inflates deflate-compressed parts", async () => {
    // Re-pack the test workbook with method 8 (deflate), the way Excel writes it.
    const stored = writeXlsxForTest([["Shareholder", "Shares"], ["Asha", 10]]);
    const view = new DataView(stored.buffer);
    const out: number[] = [];
    const central: number[][] = [];
    let p = 0;
    let offset = 0;
    const dec = new TextDecoder();
    while (view.getUint32(p, true) === 0x04034b50) {
      const nameLen = view.getUint16(p + 26, true);
      const size = view.getUint32(p + 18, true);
      const name = stored.subarray(p + 30, p + 30 + nameLen);
      const data = stored.subarray(p + 30 + nameLen, p + 30 + nameLen + size);
      const deflated = deflateRawSync(data);
      const local = new Uint8Array(30 + nameLen);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(8, 8, true);
      lv.setUint32(18, deflated.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameLen, true);
      local.set(name, 30);
      const cen = new Uint8Array(46 + nameLen);
      const cv = new DataView(cen.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(10, 8, true);
      cv.setUint32(20, deflated.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameLen, true);
      cv.setUint32(42, offset, true);
      cen.set(name, 46);
      out.push(...local, ...deflated);
      central.push([...cen]);
      offset += local.length + deflated.length;
      p += 30 + nameLen + size;
      expect(dec.decode(name)).toMatch(/^xl\//);
    }
    const cenBytes = central.flat();
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, central.length, true);
    ev.setUint16(10, central.length, true);
    ev.setUint32(12, cenBytes.length, true);
    ev.setUint32(16, offset, true);
    const file = new Uint8Array([...out, ...cenBytes, ...eocd]);
    const sheets = await readXlsx(file);
    expect(sheets[0]!.rows).toEqual([["Shareholder", "Shares"], ["Asha", "10"]]);
  });

  it("reads JSON exports", async () => {
    const p = await parseImportFile("export.json", buf(JSON.stringify({ holders: [{ name: "Asha", class: "Equity", shares: 10 }] })));
    expect(p.rows[0]).toMatchObject({ holder: "Asha", shares: 10 });
  });
});
