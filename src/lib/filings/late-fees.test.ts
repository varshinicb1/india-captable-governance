import { describe, expect, it } from "vitest";
import { additionalFeeMultiple, femaLsf, lateFee, normalMcaFee } from "./late-fees";

describe("late fees", () => {
  it("charges ₹100 a day for AOC-4 and MGT-7", () => {
    const f = lateFee({ form: "AOC-4", dueDate: "2026-10-30", on: "2026-11-09", nominalCapitalInr: 1e6 });
    expect(f.amountInr).toBe(1000);
    expect(f.certainty).toBe("rule");
    expect(lateFee({ form: "MGT-7A", dueDate: "2026-11-29", on: "2026-11-29", nominalCapitalInr: 1e6 }).amountInr).toBe(0);
  });

  it("uses the normal fee slabs", () => {
    expect(normalMcaFee(50_000)).toBe(200);
    expect(normalMcaFee(100_000)).toBe(300);
    expect(normalMcaFee(1_000_000)).toBe(400);
    expect(normalMcaFee(5_000_000)).toBe(500);
    expect(normalMcaFee(10_000_000)).toBe(600);
  });

  it("applies the Rule 12 multiples", () => {
    expect(additionalFeeMultiple("PAS-3", 10)).toBe(2);
    expect(additionalFeeMultiple("PAS-3", 45)).toBe(4);
    expect(additionalFeeMultiple("PAS-3", 75)).toBe(6);
    expect(additionalFeeMultiple("PAS-3", 120)).toBe(10);
    expect(additionalFeeMultiple("PAS-3", 400)).toBe(12);
    expect(additionalFeeMultiple("ADT-1", 10)).toBe(1);
    expect(additionalFeeMultiple("ADT-1", 20)).toBe(2);
    expect(additionalFeeMultiple("PAS-3", 45, true)).toBe(6);
    // Charge forms and SH-7 are outside the higher additional fee.
    expect(additionalFeeMultiple("SH-7", 45, true)).toBe(4);
    const f = lateFee({ form: "DIR-12", dueDate: "2026-01-01", on: "2026-02-20", nominalCapitalInr: 1e6 });
    expect(f.amountInr).toBe(1600); // 4x ₹400
    expect(f.certainty).toBe("estimate");
  });

  it("charges ₹5,000 for a late DIR-3 KYC", () => {
    expect(lateFee({ form: "DIR-3 KYC", dueDate: "2028-06-30", on: "2028-07-01", nominalCapitalInr: 0 }).amountInr).toBe(5000);
  });

  it("computes the RBI late submission fee", () => {
    // 5 months late on ₹1 crore: 7,500 + 0.025% x 1,00,00,000 x 0.42 = 7,500 + 1,050 = 8,550 -> 8,600
    const f = femaLsf("FC-GPR", 10_000_000, "2026-01-15", "2026-06-10");
    expect(f.amountInr).toBe(8600);
    expect(femaLsf("FLA", 1e9, "2026-07-15", "2026-08-01").amountInr).toBe(7500);
    // Capped at the amount involved.
    expect(femaLsf("FC-TRS", 1000, "2025-01-01", "2026-01-10").amountInr).toBe(1000);
    // Over three years: compounding instead.
    expect(femaLsf("FC-GPR", 1e6, "2020-01-01", "2026-01-01").amountInr).toBeNull();
  });

  it("does not invent a number for charge forms or MSME-1", () => {
    expect(lateFee({ form: "CHG-1", dueDate: "2026-01-01", on: "2026-02-01", nominalCapitalInr: 1e6 }).amountInr).toBeNull();
    expect(lateFee({ form: "MSME-1", dueDate: "2026-04-30", on: "2026-05-30", nominalCapitalInr: 1e6 }).certainty).toBe("verify");
  });
});
