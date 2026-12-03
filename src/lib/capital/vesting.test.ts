import { describe, expect, it } from "vitest";
import { grantVesting, vestingStatus } from "./vesting";
import { capTableAsOf, capTableVersions } from "./history";
import type { CapEvent } from "./capital";

describe("vesting", () => {
  const s = { startDate: "2025-01-15", totalMonths: 48, cliffMonths: 12, frequencyMonths: 1 as const };
  it("vests nothing before the cliff, then a quarter at the cliff, then monthly", () => {
    expect(vestingStatus(4800, s, "2026-01-14").vestedAsOf).toBe(0);
    const atCliff = vestingStatus(4800, s, "2026-01-15");
    expect(atCliff.vestedAsOf).toBe(1200);
    expect(atCliff.nextVestDate).toBe("2026-02-15");
    expect(atCliff.nextVestUnits).toBe(100);
    expect(vestingStatus(4800, s, "2026-12-03").vestedAsOf).toBe(2200);
    const done = vestingStatus(4800, s, "2030-01-01");
    expect(done.vestedAsOf).toBe(4800);
    expect(done.nextVestDate).toBeNull();
    expect(done.fullyVestedOn).toBe("2029-01-15");
  });
  it("flags a cliff under a year and uses custom schedules over the default", () => {
    expect(vestingStatus(100, { ...s, cliffMonths: 6 }, "2026-01-01").warnings).toHaveLength(1);
    const out = grantVesting(
      [{ holder: "Kiran", series: "ESOP 2024", granted: 1200, recordedVested: 0, issueDate: "2024-01-01" }],
      [{ holder: "kiran ", series: "ESOP 2024", schedule: { startDate: "2025-01-01", totalMonths: 36, cliffMonths: 12, frequencyMonths: 3 } }],
      "2026-07-01",
    );
    expect(out[0]!.custom).toBe(true);
    expect(out[0]!.vestedAsOf).toBe(600); // 18 months, quarterly steps
    expect(out[0]!.drift).toBe(600);
  });
});

describe("cap table on a date", () => {
  const ev = (p: Partial<CapEvent>): CapEvent => ({ id: "x", eventType: "allotment", eventDate: "2024-01-01", kind: "equity", series: "Equity", holder: "Asha", counterparty: null, quantity: 0, pricePerUnit: 0, amountInr: 0, ...p });
  const events = [
    ev({ quantity: 9000 }),
    ev({ holder: "Fund", kind: "ccps", series: "Seed", eventDate: "2025-06-01", quantity: 1000 }),
    ev({ eventType: "transfer_out", eventDate: "2026-01-01", quantity: 900, counterparty: "Meera" }),
    ev({ eventType: "transfer_in", eventDate: "2026-01-01", holder: "Meera", quantity: 900, counterparty: "Asha" }),
    ev({ eventType: "grant", kind: "esop_grant", series: "ESOP", holder: "Kiran", eventDate: "2026-02-01", quantity: 50 }),
  ];
  it("replays the ledger up to the date", () => {
    expect(capTableAsOf(events, "2025-01-01").holdings).toEqual([{ holder: "Asha", series: "Equity", kind: "equity", units: 9000, pct: 100 }]);
    const later = capTableAsOf(events, "2026-03-01");
    expect(later.totalShares).toBe(10000);
    expect(later.holdings.map((h) => [h.holder, h.units, h.pct])).toEqual([["Asha", 8100, 81], ["Fund", 1000, 10], ["Meera", 900, 9]]);
    expect(later.optionsOutstanding).toBe(50);
    expect(capTableVersions(events)[0]).toBe("2026-02-01");
  });
});
