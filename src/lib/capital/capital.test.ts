import { describe, expect, it } from "vitest";
import { buildCapitalOverview, type CapEvent, type CapInstrument, type CapitalEntry } from "./capital";

const startup = { faceValueInr: 10, authorisedShares: 100_000, latestValuationInr: 0 };
const inst = (p: Partial<CapInstrument>): CapInstrument => ({
  holder: "X", holderType: "investor", kind: "equity", series: "Equity", shares: 0, investedInr: 0, interestPct: 0, accruedYears: 0, issueDate: null, ...p,
});
const ev = (p: Partial<CapEvent>): CapEvent => ({
  id: "00000000-0000-4000-8000-000000000001", eventType: "allotment", eventDate: "2026-11-01", kind: "ccps", series: "Seed CCPS", holder: "Fund", counterparty: null, quantity: 1000, pricePerUnit: 500, amountInr: 0, ...p,
});

describe("capital overview", () => {
  const instruments = [
    inst({ holder: "Asha", holderType: "founder", shares: 80_000 }),
    inst({ holder: "Fund", kind: "ccps", series: "Seed CCPS", shares: 10_000, investedInr: 5_000_000, issueDate: "2026-11-01" }),
    inst({ holder: "Angel", kind: "ccd", series: "Bridge CCD", investedInr: 1_000_000, interestPct: 10, accruedYears: 0.5 }),
  ];

  it("splits paid-up capital and securities premium and flags low headroom", () => {
    const o = buildCapitalOverview({ startup, instruments, events: [], entries: [], residency: [], today: "2026-12-03" });
    expect(o.capital.paidUpCapitalInr).toBe(900_000);
    expect(o.capital.securitiesPremiumInr).toBe(5_000_000 - 100_000);
    expect(o.capital.convertibleInterestInr).toBe(50_000);
    expect(o.capital.totalRaisedInr).toBe(6_000_000);
    expect(o.capital.headroomPct).toBe(10);
    expect(o.rounds.map((r) => r.series)).toEqual(["Seed CCPS", "Bridge CCD"]);
  });

  it("works out stamp duty, money received and the 60-day allotment rule", () => {
    const entries: CapitalEntry[] = [
      { id: "cap_1", kind: "receipt", entryDate: "2026-08-01", data: { holder: "Fund", series: "Seed CCPS", amountInr: 400_000, mode: "foreign_remittance" } },
    ];
    const o = buildCapitalOverview({
      startup, instruments, events: [ev({})], entries, residency: [{ name: "Fund", residentStatus: "non_resident" }], today: "2026-11-10",
    });
    const iss = o.issues[0]!;
    expect(iss.considerationInr).toBe(500_000);
    expect(iss.stampDutyInr).toBe(25); // 0.005%
    expect(iss.pas3Due).toBe("2026-11-16"); // private placement: 15 days (s.42(9))
    expect(iss.fcgprDue).toBe("2026-12-01");
    expect(iss.checks.some((c) => c.tone === "late" && c.label.includes("92 days"))).toBe(true);
    expect(iss.checks.some((c) => c.label.includes("not yet received"))).toBe(true);
    expect(o.rounds.find((r) => r.series === "Seed CCPS")!.pendingInr).toBe(4_600_000);
  });

  it("flags a foreign issue below the fair value in force on that date", () => {
    const entries: CapitalEntry[] = [
      { id: "cap_v", kind: "valuation", entryDate: "2026-10-01", data: { fmvPerShareInr: 600, method: "dcf", valuer: "MB", valuerType: "merchant_banker", purpose: "fema" } },
    ];
    const o = buildCapitalOverview({
      startup, instruments, events: [ev({})], entries, residency: [{ name: "fund", residentStatus: "non_resident" }], today: "2026-12-03",
    });
    expect(o.valuation.issueBelowFmv).toHaveLength(1);
    expect(o.valuation.validForEsopUntil).toBe("2027-03-30");
  });

  it("computes ESOP perquisite, transfer stamp duty and dividend deadlines", () => {
    const entries: CapitalEntry[] = [
      { id: "cap_e", kind: "exercise", entryDate: "2026-11-20", data: { holder: "Kiran", series: "ESOP 2024", options: 100, strikeInr: 10, fmvInr: 250, paidInr: 1000 } },
      { id: "cap_d", kind: "dividend", entryDate: "2026-10-01", data: { series: "Equity", perShareInr: 2, sharesEligible: 1000, kind: "interim" } },
    ];
    const events = [ev({ id: "t", eventType: "transfer_in", kind: "equity", series: "Equity", holder: "Meera", counterparty: "Asha", quantity: 100, pricePerUnit: 1000 })];
    const o = buildCapitalOverview({ startup, instruments, events, entries, residency: [], today: "2026-12-03" });
    expect(o.exercises[0]!.perquisiteInr).toBe(24_000);
    // An ESOP allotment is not a private placement: PAS-3 within 30 days (Rule 12(1)).
    expect(o.exercises[0]!.pas3Due).toBe("2026-12-20");
    expect(o.transfers[0]!.stampDutyInr).toBe(15); // 0.015% of 1,00,000
    expect(o.dividends[0]!.payBy).toBe("2026-10-31");
    expect(o.dividends[0]!.tone).toBe("late");
    expect(o.issues).toHaveLength(0);
  });
});
