import { describe, expect, it } from "vitest";
import { acceptanceState, financialYear, taxStatements, buildHolderEquity, exitScenario, grantTermsFingerprint, optionGain, sharePrice, vestingTimeline } from "./equity";

const schedule = { startDate: "2024-01-15", totalMonths: 48, cliffMonths: 12, frequencyMonths: 1 as const };

describe("portal equity maths", () => {
  it("prefers a valuation report over the last round for the share price", () => {
    expect(sharePrice({ latestFmvPerShareInr: 120, latestFmvDate: "2026-10-01", latestValuationInr: 1e9, totalFdShares: 1e6 })).toEqual({
      perShareInr: 120,
      basis: "fmv_report",
      asOf: "2026-10-01",
    });
    expect(sharePrice({ latestValuationInr: 1e9, totalFdShares: 1e6 }).perShareInr).toBe(1000);
    expect(sharePrice({ latestValuationInr: 0, totalFdShares: 0 }).basis).toBe("none");
  });

  it("never values an underwater option below zero", () => {
    expect(optionGain(100, 5, 10)).toBe(0);
    expect(optionGain(100, 15, 10)).toBe(500);
  });

  it("draws a timeline that starts at the cliff and ends fully vested", () => {
    const t = vestingTimeline(4800, schedule);
    expect(t[0]).toEqual({ date: "2024-01-15", cumulative: 0 });
    expect(t[1]).toEqual({ date: "2025-01-15", cumulative: 1200 });
    expect(t[t.length - 1]).toEqual({ date: "2028-01-15", cumulative: 4800 });
    expect(t.length).toBe(2 + 36);
  });

  it("builds one holder's view with vesting, exercises and value", () => {
    const eq = buildHolderEquity({
      instruments: [
        { id: "g1", kind: "esop_grant", series: "ESOP 2024", shares: 4800, vestedShares: 0, strikeInr: 10, investedInr: 0, issueDate: "2024-01-15" },
        { id: "s1", kind: "equity", series: "Equity", shares: 1000, vestedShares: 0, strikeInr: 0, investedInr: 10000, issueDate: null },
        { id: "n1", kind: "ccd", series: "CCD", shares: 0, vestedShares: 0, strikeInr: 0, investedInr: 500000, issueDate: null },
      ],
      schedules: [],
      exercises: [{ series: "ESOP 2024", options: 200, date: "2026-06-01" }],
      price: { perShareInr: 50, basis: "fmv_report", asOf: "2026-10-01" },
      totalFdShares: 100_000,
      today: "2026-01-15",
    });
    const g = eq.grants[0]!;
    expect(g.vestedAsOf).toBe(2400);
    expect(g.exercised).toBe(200);
    expect(g.exercisable).toBe(2200);
    expect(g.vestedGainInr).toBe(2200 * 40);
    expect(eq.shares.map((s) => s.id)).toEqual(["s1", "n1"]);
    expect(eq.shares[1]!.pendingConversion).toBe(true);
    expect(eq.totals.sharesHeld).toBe(1000);
    expect(eq.totals.fdPct).toBeCloseTo(((1000 + 4600) / 100_000) * 100, 6);
  });

  it("asks for a new acceptance when the grant's terms change", () => {
    const base = { id: "g1", series: "ESOP", granted: 1000, strikeInr: 10, schedule };
    const a = grantTermsFingerprint(base);
    expect(grantTermsFingerprint({ ...base })).toBe(a);
    expect(grantTermsFingerprint({ ...base, granted: 2000 })).not.toBe(a);
    expect(grantTermsFingerprint({ ...base, strikeInr: 12 })).not.toBe(a);
    expect(acceptanceState({ id: "g1", fingerprintHash: "h2" }, [{ instrumentId: "g1", termsHash: "h1" }])).toBe("terms_changed");
    expect(acceptanceState({ id: "g1", fingerprintHash: "h1" }, [{ instrumentId: "g1", termsHash: "h1" }])).toBe("accepted");
    expect(acceptanceState({ id: "g1", fingerprintHash: "h1" }, [{ instrumentId: "g2", termsHash: "h1" }])).toBe("pending");
  });

  it("values equity at an exit pro rata", () => {
    const r = exitScenario({ exitValuationInr: 1e9, totalFdShares: 1e6, options: [{ units: 1000, strikeInr: 10 }], shares: 500 });
    expect(r.perShareInr).toBe(1000);
    expect(r.optionsValueInr).toBe(990_000);
    expect(r.exerciseCostInr).toBe(10_000);
    expect(r.sharesValueInr).toBe(500_000);
  });

  it("groups exercise perquisites by Indian financial year", () => {
    expect(financialYear("2026-03-31")).toBe("FY 2025-26");
    expect(financialYear("2026-04-01")).toBe("FY 2026-27");
    const t = taxStatements([
      { series: "ESOP", options: 100, date: "2026-05-01", strikeInr: 10, fmvInr: 60 },
      { series: "ESOP", options: 50, date: "2026-06-01", strikeInr: 10, fmvInr: 5 },
      { series: "ESOP", options: 10, date: "2025-12-01", strikeInr: 10, fmvInr: 40 },
    ]);
    expect(t.map((r) => [r.fy, r.perquisiteInr])).toEqual([
      ["FY 2026-27", 5000],
      ["FY 2025-26", 300],
    ]);
  });
});
