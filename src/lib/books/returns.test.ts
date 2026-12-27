import { describe, expect, it } from "vitest";
import { plainReturn, plainTitle } from "./returns";

describe("plain names for returns", () => {
  it.each([
    ["GSTR-1", "2026-12", "Sales return for December (GSTR-1)"],
    ["GSTR3B", "2026-12", "GST summary and payment for December (GSTR-3B)"],
    ["CMP-08", "2026-12", "Quarterly tax for shops on composition (CMP-08)"],
    ["GSTR-4", "2026-27", "Yearly return for shops on composition (GSTR-4)"],
    ["PMT_06", "2027-01", "GST payment for January (PMT-06)"],
    ["TDS_PAYMENT", "2026-12", "TDS payment for December"],
    ["TDS_QUARTERLY", "2026-Q3", "TDS return for 2026-Q3"],
    ["PF_ECR", "2026-12", "PF and ESI payment for December"],
    ["LUT", "2026-12", "LUT for December"],
  ])("%s", (type, period, name) => expect(plainReturn({ returnType: type, period })).toBe(name));

  it("keeps what our own titles say and only swaps the form names", () => {
    expect(plainTitle("GSTR-3B and GST payment for December 2026")).toBe("GST summary and payment for December (GSTR-3B)");
    expect(plainTitle("GSTR-1 (sales invoices)")).toBe("Sales return (GSTR-1)");
    expect(plainTitle("GSTR-9 annual return (FY 2025-26)")).toBe("Yearly GST return for FY 2025-26 (GSTR-9)");
    for (const t of ["AOC-4 financial statements", "Deposit TDS deducted in December 2026", "GSTR-3B Summary Return & Telangana Professional Tax"]) expect(plainTitle(t)).toBe(t);
  });
});
