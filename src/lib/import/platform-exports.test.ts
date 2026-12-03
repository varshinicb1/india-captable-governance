import { describe, expect, it } from "vitest";
import { parseImportFile } from "./normalize";

/**
 * Headers as Carta, Qapita, Eqvista and Pulley write them in their cap table exports, so people switching
 * tools can drop the file in without remapping columns.
 */
const buf = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;

const EXPORTS: Record<string, string> = {
  carta: [
    "Stakeholder Name,Stakeholder Email,Share Class,Certificate ID,Quantity,Issue Date,Price per Share,Cash Paid",
    "Asha Rao,asha@example.com,Common,CS-1,6000000,2021-04-05,10,60000000",
    "Seedfund LLP,ops@seedfund.example,Series Seed Preferred,PS-1,1200000,2023-08-14,250,300000000",
    "Vikram Iyer,vikram@example.com,Option Plan 2022,ES-14,40000,2023-01-10,,",
  ].join("\n"),
  qapita: [
    "Shareholder Name,PAN,Residential Status,Security Type,Class,No. of Securities,Date of Allotment,Issue Price (INR),Amount Invested (INR)",
    "Asha Rao,ABCPR1234K,Resident,Equity Shares,Equity,60,00,000,05/04/2021,10,6,00,00,000",
  ].join("\n").replace('60,00,000', '"60,00,000"').replace('6,00,00,000', '"6,00,00,000"'),
  eqvista: [
    "Holder Name,Holder Type,Security,Shares,Issue Date,Price Per Share",
    "Asha Rao,Founder,Common Stock,6000000,04/05/2021,10",
    "Angel One,Investor,CCPS Series A,50000,15/09/2024,1200",
  ].join("\n"),
  pulley: [
    "Stakeholder,Email,Security,Shares,Issue date,Strike price",
    "Asha Rao,asha@example.com,Common,6000000,2021-04-05,",
    "Meera N,meera@example.com,ESOP 2023,25000,2024-02-01,50",
  ].join("\n"),
};

describe("Imports from other cap table tools", () => {
  it.each(Object.entries(EXPORTS))("reads a %s export without manual mapping", async (tool, csv) => {
    const preview = await parseImportFile(`${tool}-export.csv`, buf(csv));
    const mapped = preview.columns.map((c) => c.field);
    expect(mapped, tool).toContain("holder");
    expect(mapped, tool).toContain("shares");
    expect(preview.rows.length, tool).toBeGreaterThan(0);
    expect(preview.totals.errorRows, `${tool}: ${JSON.stringify(preview.rows.flatMap((r) => r.errors))}`).toBe(0);
    const asha = preview.rows.find((r) => r.holder === "Asha Rao")!;
    expect(asha.shares).toBe(6_000_000);
    expect(asha.kind).toBe("equity");
  });

  it("classifies preferred, CCPS and option rows", async () => {
    const carta = await parseImportFile("carta.csv", buf(EXPORTS.carta!));
    expect(carta.rows.find((r) => r.holder === "Seedfund LLP")!.kind).toBe("ccps");
    expect(carta.rows.find((r) => r.holder === "Vikram Iyer")!.kind).toBe("esop_grant");
    const pulley = await parseImportFile("pulley.csv", buf(EXPORTS.pulley!));
    expect(pulley.rows.find((r) => r.holder === "Meera N")!.strikeInr).toBe(50);
  });
});
