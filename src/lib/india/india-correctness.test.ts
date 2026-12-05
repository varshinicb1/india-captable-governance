import { describe, expect, it } from "vitest";
import { vestingStatus } from "@/lib/capital/vesting";
import { vestingTimeline } from "@/lib/portal/equity";
import { rupeesInWords, renderTemplate } from "@/lib/templates/engine";
import { checkCin } from "@/lib/letterhead/india-ids";
import { statutoryDeadlines } from "@/lib/filings/statutory-calendar";

describe("India correctness audit (Dec 2026)", () => {
  it("vests the last tranche when the schedule length is not a multiple of the frequency", () => {
    const s = { startDate: "2025-01-01", totalMonths: 50, cliffMonths: 12, frequencyMonths: 12 as const };
    expect(vestingStatus(5000, s, "2029-03-01").vestedAsOf).toBe(5000);
    expect(vestingStatus(5000, s, "2029-02-28").vestedAsOf).toBe(4800);
    expect(vestingTimeline(5000, s).at(-1)).toEqual({ date: "2029-03-01", cumulative: 5000 });
  });

  it("vests on the last day of a short month for a grant made on the 31st", () => {
    const s = { startDate: "2025-01-31", totalMonths: 48, cliffMonths: 12, frequencyMonths: 1 as const };
    const atCliff = vestingStatus(4800, s, "2026-01-31");
    expect(atCliff.vestedAsOf).toBe(1200);
    expect(atCliff.nextVestDate).toBe("2026-02-28");
    expect(vestingStatus(4800, s, "2026-02-28").vestedAsOf).toBe(1300);
  });

  it("writes rupees in words without a 100-paise slip", () => {
    expect(rupeesInWords(10.999)).toBe("Rupees Eleven only");
    expect(rupeesInWords(1234.56)).toBe("Rupees One Thousand Two Hundred Thirty Four and Fifty Six Paise only");
    expect(rupeesInWords(1_00_00_000)).toBe("Rupees One Crore only");
  });

  it("shows paise with two decimals in the money filter", () => {
    expect(renderTemplate("{{a|money}} {{b|money}}", { a: "1234.5", b: "100000" }).text).toBe("₹1,234.50 ₹1,00,000\n");
  });

  it("accepts Telangana CINs that use TS", () => {
    expect(checkCin("U62099TS2025PTC197309").status).toBe("ok");
  });

  it("uses the Income-tax Act 2025 TDS forms from tax year 2026-27 and adds GSTR-9", () => {
    const items = statutoryDeadlines("2026-05-01", "2027-01-31", { gst: true, payroll: false });
    const q4 = items.find((i) => i.key === "tds-return-2025-5")!;
    expect(q4.title).toContain("24Q");
    const q1 = items.find((i) => i.key === "tds-return-2026-7")!;
    expect(q1.title).toContain("Form 138");
    expect(q1.penaltyRisk).toContain("s.427");
    const gstr9 = items.find((i) => i.key === "gstr9-2026")!;
    expect(gstr9.dueDate).toBe("2026-12-31");
    expect(gstr9.title).toContain("2025-26");
    expect(statutoryDeadlines("2026-05-01", "2027-01-31", { gst: false, payroll: false }).some((i) => i.key.startsWith("gstr9"))).toBe(false);
  });
});
