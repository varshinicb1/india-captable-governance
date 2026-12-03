import { describe, expect, it } from "vitest";
import type { Instrument } from "./types";
import { adjustedConversionPrice, antiDilution } from "./antidilution";
import { pendingConversions } from "./conversions";
import { applyCorporateAction } from "./corporate-actions";
import { exerciseTax, taxYearEnd } from "./esop-tax";
import { leaverOutcome } from "./leaver";
import { poolHealth, poolTopUp } from "./pool";
import { largestRemainder, proRataRights, rightsEntitlement, rightsOfferLetter } from "./prorata";
import { reviewTransfer } from "./transfer-rights";
import { blackScholesCall, esopExpenseSchedule, normCdf, tranchesFor } from "./indas102";
import { liquidityProgramme } from "./buyback";
import { ownershipOnBasis } from "./basis";
import { vestingWithTerms } from "../capital/vesting";
import { valuationAlerts } from "../capital/valuation-alerts";
import type { CapitalEntry } from "../capital/capital";

let n = 0;
const mk = (o: Partial<Instrument>): Instrument => ({
  id: `i${n++}`,
  holder: "X",
  holderType: "investor",
  kind: "equity",
  series: "Equity",
  shares: 0,
  vestedShares: 0,
  investedInr: 0,
  conversionRatio: 1,
  liqMultiple: 1,
  participating: false,
  participationCapMultiple: 0,
  seniority: 1,
  strikeInr: 0,
  interestPct: 0,
  discountPct: 0,
  capInr: 0,
  paidToDateInr: 0,
  accruedYears: 0,
  ...o,
});

// 600k founder equity, 100k pool, 100k CCPS bought for ₹1 crore (₹100 a share).
const table = () => [
  mk({ holder: "F1", holderType: "founder", shares: 600_000 }),
  mk({ holder: "ESOP Pool (Unallocated)", holderType: "pool", kind: "esop_pool", shares: 100_000 }),
  mk({ holder: "Fund", kind: "ccps", series: "Seed CCPS", shares: 100_000, investedInr: 10_000_000 }),
];

describe("anti-dilution", () => {
  it("broad-based weighted average uses fully diluted shares", () => {
    // A = 800,000; B = 100,000 × 50 / 100 = 50,000; C = 100,000 → 100 × 850k / 900k
    const r = antiDilution(table(), { newPriceInr: 50, newSharesIssued: 100_000, method: "broad_weighted" });
    expect(r.baseShares).toBe(800_000);
    expect(r.rows[0]!.adjustedPriceInr).toBe(94.4444);
    expect(r.rows[0]!.sharesAfter).toBe(105_882);
    expect(r.rows[0]!.extraShares).toBe(5_882);
    expect(r.downRound).toBe(true);
  });
  it("narrow-based uses issued shares only and protects more", () => {
    const r = antiDilution(table(), { newPriceInr: 50, newSharesIssued: 100_000, method: "narrow_weighted" });
    expect(r.baseShares).toBe(700_000);
    expect(r.rows[0]!.adjustedPriceInr).toBe(93.75);
    expect(r.rows[0]!.sharesAfter).toBe(106_666);
  });
  it("full ratchet drops to the new price; up rounds change nothing", () => {
    expect(antiDilution(table(), { newPriceInr: 50, newSharesIssued: 1, method: "full_ratchet" }).rows[0]!.sharesAfter).toBe(200_000);
    const up = antiDilution(table(), { newPriceInr: 120, newSharesIssued: 100_000, method: "broad_weighted" });
    expect(up.totalExtraShares).toBe(0);
    expect(up.downRound).toBe(false);
    expect(adjustedConversionPrice({ originalPriceInr: 100, newPriceInr: 50, newSharesIssued: 10, sharesOutstanding: 10, method: "none" })).toBe(100);
  });
});

describe("pending conversions", () => {
  it("shows a SAFE converting at its cap when the cap beats the discount", () => {
    const inst = [
      mk({ holder: "F1", holderType: "founder", shares: 900_000 }),
      mk({ holder: "Pool", holderType: "pool", kind: "esop_pool", shares: 100_000 }),
      mk({ holder: "Angel", kind: "isafe", series: "iSAFE", investedInr: 10_000_000, capInr: 50_000_000, discountPct: 20 }),
    ];
    const r = pendingConversions(inst, { preMoneyInr: 100_000_000, investmentInr: 20_000_000 });
    const safe = r.rows.find((x) => x.kind === "isafe")!;
    expect(safe.basis).toBe("valuation cap");
    expect(safe.conversionPriceInr).toBe(50);
    expect(safe.shares).toBe(200_000);
    expect(safe.capBitesAbovePreMoneyInr).toBe(62_500_000);
    expect(r.noteShares).toBe(200_000);
    expect(r.notePctPost).toBeCloseTo((200_000 / r.postFd) * 100, 10);
  });
});

describe("corporate actions", () => {
  const inst = () => [
    ...table(),
    mk({ holder: "Asha", holderType: "employee", kind: "esop_grant", shares: 1_000, strikeInr: 10 }),
  ];
  it("1:10 split multiplies shares, divides face value and strikes, adjusts CCPS ratio", () => {
    const r = applyCorporateAction(inst(), { faceValueInr: 10, authorisedShares: 1_000_000 }, { type: "split", ratio: 10 });
    expect(r.faceValueAfter).toBe(1);
    expect(r.authorisedAfter).toBe(10_000_000);
    const by = (h: string) => r.lines.find((l) => l.holder === h)!;
    expect(by("F1").sharesAfter).toBe(6_000_000);
    expect(by("Fund").sharesAfter).toBe(100_000);
    expect(by("Fund").conversionRatioAfter).toBe(10);
    expect(by("Asha").sharesAfter).toBe(10_000);
    expect(by("Asha").strikeAfter).toBe(1);
    // Total exercise price is unchanged.
    expect(by("Asha").sharesAfter * by("Asha").strikeAfter).toBe(1_000 * 10);
  });
  it("bonus 1 for 3 rounds fractions down and checks reserves", () => {
    const r = applyCorporateAction(
      [mk({ holder: "A", shares: 1_000 }), mk({ holder: "B", shares: 3 })],
      { faceValueInr: 10, authorisedShares: 1_500, freeReservesInr: 1_000 },
      { type: "bonus", bonusFor: 1, per: 3 },
    );
    expect(r.lines[0]!.sharesAfter).toBe(1_333);
    expect(r.lines[0]!.fractionDropped).toBeCloseTo(1 / 3, 6);
    expect(r.lines[1]!.sharesAfter).toBe(4);
    expect(r.newEquityShares).toBe(334);
    expect(r.bonusCapitalisedInr).toBe(3_340);
    expect(r.checks.find((c) => c.label.startsWith("Free reserves"))!.ok).toBe(false);
  });
  it("rejects a non-whole split ratio", () => {
    expect(() => applyCorporateAction(table(), { faceValueInr: 10, authorisedShares: 1 }, { type: "split", ratio: 2.5 })).toThrow();
  });
});

describe("ESOP exercise tax", () => {
  it("defers perquisite tax for an eligible start-up until the earliest trigger", () => {
    const r = exerciseTax({
      options: 1_000,
      strikeInr: 10,
      fmvInr: 110,
      exerciseDate: "2026-06-15",
      marginalRatePct: 31.2,
      eligibleStartup: true,
      valuationDate: "2026-03-01",
      leavingDate: "2028-01-10",
    });
    expect(r.perquisiteInr).toBe(100_000);
    expect(r.taxInr).toBe(31_200);
    expect(r.tdsNowInr).toBe(0);
    expect(r.deferralEndsOn).toBe("2032-03-31");
    expect(r.deferralTrigger).toBe("leaving");
    expect(r.taxDueBy).toBe("2028-01-24");
    expect(r.checks[0]!.ok).toBe(true); // 106 days old
  });
  it("deducts TDS at once for other companies and flags a stale valuation", () => {
    const r = exerciseTax({ options: 100, strikeInr: 10, fmvInr: 60, exerciseDate: "2026-12-01", marginalRatePct: 30, eligibleStartup: false, valuationDate: "2026-01-01" });
    expect(r.tdsNowInr).toBe(1_500);
    expect(r.netCashToExerciseInr).toBe(2_500);
    expect(r.checks[0]!.ok).toBe(false);
  });
  it("knows the Indian tax year", () => {
    expect(taxYearEnd("2026-03-31")).toBe("2026-03-31");
    expect(taxYearEnd("2026-04-01")).toBe("2027-03-31");
  });
});

describe("leavers", () => {
  const base = { granted: 4_800, vestedAtLeaving: 1_200, exercised: 200, leavingDate: "2026-11-30", exerciseWindowMonths: 3, badLeaverForfeitsVested: true };
  it("good leaver keeps vested options for the window; unvested go back to the pool", () => {
    const r = leaverOutcome({ ...base, type: "good" });
    expect(r.keepExercisable).toBe(1_000);
    expect(r.returnToPoolNow).toBe(3_600);
    expect(r.exerciseBy).toBe("2027-02-28");
  });
  it("bad leaver forfeits everything unexercised", () => {
    expect(leaverOutcome({ ...base, type: "bad" }).returnToPoolNow).toBe(4_600);
    expect(leaverOutcome({ ...base, type: "bad", badLeaverForfeitsVested: false }).keepExercisable).toBe(1_000);
  });
  it("death vests everything (Rule 12(8))", () => {
    const r = leaverOutcome({ ...base, type: "death" });
    expect(r.keepExercisable).toBe(4_600);
    expect(r.returnToPoolNow).toBe(0);
  });
});

describe("pool", () => {
  it("tops up so unallocated options hit the target of fully diluted", () => {
    const r = poolTopUp(table(), 20);
    expect(r.topUp).toBe(75_000);
    expect(r.unallocatedAfterPct).toBeCloseTo(20, 10);
  });
  it("warns when planned grants exceed what is left", () => {
    const h = poolHealth(table(), { plannedGrants: 150_000 });
    expect(h.level).toBe("low");
    expect(h.shortfall).toBe(50_000);
  });
});

describe("pro-rata and rights", () => {
  it("largest remainder always sums to the total", () => {
    expect(largestRemainder([2, 1, 1], 3)).toEqual([1, 1, 1]);
    const a = largestRemainder([333, 333, 334], 1_000);
    expect(a.reduce((x, y) => x + y, 0)).toBe(1_000);
  });
  it("rights issue is offered on equity holdings only", () => {
    const r = rightsEntitlement([...table(), mk({ holder: "F2", holderType: "founder", shares: 200_000 })], 80_000, 50);
    expect(r.map((x) => x.holder)).toEqual(["F1", "F2"]);
    expect(r[0]!.shares).toBe(60_000);
    expect(r[1]!.shares).toBe(20_000);
    expect(r[0]!.amountInr).toBe(3_000_000);
    expect(rightsOfferLetter({ company: "Acme", holder: "F1", sharesHeld: 1, sharesOffered: 1, pricePerShareInr: 1, faceValueInr: 10, offerDate: "2026-12-03", closeDate: "2026-12-20", renounceable: true })).toContain("section 62(1)(a)");
  });
  it("contractual pro-rata uses fully diluted percentage", () => {
    const r = proRataRights(table(), 8_000_000, 100);
    expect(r).toHaveLength(1);
    expect(r[0]!.shares).toBe(10_000); // 12.5% of 80,000
  });
});

describe("secondary transfer review", () => {
  it("allocates ROFR, triggers tag on a founder sale and checks FEMA pricing", () => {
    const inst = [...table(), mk({ holder: "Fund 2", kind: "ccps", series: "Seed CCPS", shares: 300_000, investedInr: 30_000_000 })];
    const r = reviewTransfer(inst, { seller: "F1", buyer: "Buyer", shares: 100_000, pricePerShareInr: 90, sellerResident: true, buyerResident: false, fmvPerShareInr: 100 });
    expect(r.rofr).toEqual([
      { holder: "Fund 2", shares: 75_000 },
      { holder: "Fund", shares: 25_000 },
    ]);
    expect(r.tagAlong).not.toBeNull();
    expect(r.tagAlong!.find((t) => t.holder === "Fund")!.mayAlsoSell).toBe(16_666);
    expect(r.checks.some((c) => c.tone === "late" && c.label.includes("below fair value"))).toBe(true);
    expect(r.stampDutyInr).toBe(1_350);
    expect(r.forms.some((f) => f.startsWith("FC-TRS"))).toBe(true);
  });
});

describe("Ind AS 102", () => {
  it("normal CDF and Black-Scholes match textbook values", () => {
    expect(normCdf(0)).toBeCloseTo(0.5, 14);
    expect(normCdf(1)).toBeCloseTo(0.841344746068543, 12);
    expect(normCdf(-1.96)).toBeCloseTo(0.0249978951482204, 12);
    expect(blackScholesCall({ spotInr: 100, strikeInr: 100, years: 1, volatilityPct: 20, riskFreePct: 5, dividendYieldPct: 0 })).toBe(10.4506);
    expect(blackScholesCall({ spotInr: 100, strikeInr: 0, years: 1, volatilityPct: 20, riskFreePct: 5, dividendYieldPct: 0 })).toBe(100);
  });
  it("spreads each tranche over its own vesting period and adds up", () => {
    const one = esopExpenseSchedule({ grantDate: "2026-04-01", tranches: [{ vestDate: "2027-04-01", options: 1_200 }], fairValuePerOptionInr: 10, annualForfeiturePct: 0 });
    expect(one.years).toEqual([{ label: "FY 2026-27", yearEnd: "2027-03-31", expenseInr: 12_000, cumulativeInr: 12_000 }]);
    const tr = tranchesFor("2026-07-15", 4_800, 48, 12, 12);
    expect(tr.map((t) => t.options)).toEqual([1_200, 1_200, 1_200, 1_200]);
    const s = esopExpenseSchedule({ grantDate: "2026-07-15", tranches: tr, fairValuePerOptionInr: 25.5, annualForfeiturePct: 0 });
    expect(s.years.reduce((a, y) => a + y.expenseInr, 0)).toBe(Math.round(4_800 * 25.5));
    // Graded vesting front-loads: the first year carries the most.
    expect(s.years[0]!.expenseInr).toBeGreaterThan(s.years[2]!.expenseInr);
  });
});

describe("liquidity programme", () => {
  it("caps each seller and prorates when oversubscribed", () => {
    const r = liquidityProgramme({
      pricePerShareInr: 100,
      budgetInr: 10_000,
      maxSellPct: 50,
      buyer: "investor",
      participants: [
        { holder: "A", vestedShares: 200, offered: 200 },
        { holder: "B", vestedShares: 100, offered: 100 },
      ],
    });
    expect(r.prorated).toBe(true);
    expect(r.rows.map((x) => x.accepted)).toEqual([67, 33]);
    expect(r.spendInr).toBe(10_000);
  });
  it("checks s.68 limits for a company buyback", () => {
    const r = liquidityProgramme({
      pricePerShareInr: 100, budgetInr: 1_000_000, maxSellPct: 100, buyer: "company",
      participants: [{ holder: "A", vestedShares: 10_000, offered: 10_000 }],
      paidUpCapitalInr: 1_000_000, freeReservesInr: 4_000_000, specialResolution: false,
    });
    expect(r.checks[0]!.ok).toBe(false); // ₹10 lakh > 10% of ₹50 lakh
  });
});

describe("ownership basis", () => {
  it("issued, outstanding and fully diluted differ by options and pool", () => {
    const inst = [...table(), mk({ holder: "Asha", holderType: "employee", kind: "esop_grant", shares: 50_000 })];
    expect(ownershipOnBasis(inst, "issued").total).toBe(700_000);
    expect(ownershipOnBasis(inst, "outstanding").total).toBe(750_000);
    expect(ownershipOnBasis(inst, "fully_diluted").total).toBe(850_000);
    const pct = ownershipOnBasis(inst, "issued").rows.reduce((a, r) => a + r.pct, 0);
    expect(pct).toBeCloseTo(100, 10);
  });
});

describe("vesting terms", () => {
  const schedule = { startDate: "2025-01-01", totalMonths: 48, cliffMonths: 12, frequencyMonths: 1 as const };
  it("single trigger accelerates everything on change of control", () => {
    const r = vestingWithTerms({ timeOptions: 4_800, schedule, milestones: [], acceleration: { trigger: "single", pct: 100, changeOfControlOn: "2026-01-01" } }, "2025-01-01", "2026-02-01");
    expect(r.vested).toBe(4_800);
  });
  it("50% single trigger: half now, the rest keeps vesting at half speed", () => {
    const r = vestingWithTerms({ timeOptions: 4_800, schedule, milestones: [], acceleration: { trigger: "single", pct: 50, changeOfControlOn: "2026-01-01" } }, "2025-01-01", "2026-01-01");
    expect(r.vested).toBe(1_200 + 1_800);
  });
  it("double trigger waits for a termination inside the window", () => {
    const acc = { trigger: "double" as const, pct: 100, changeOfControlOn: "2026-01-01", windowMonths: 12 };
    expect(vestingWithTerms({ timeOptions: 4_800, schedule, milestones: [], acceleration: acc }, "2025-01-01", "2026-02-01").vested).toBe(1_300);
    expect(vestingWithTerms({ timeOptions: 4_800, schedule, milestones: [], acceleration: { ...acc, terminatedOn: "2026-06-01" } }, "2025-01-01", "2026-07-01").vested).toBe(4_800);
  });
  it("milestones met in the first year vest on the first anniversary", () => {
    const terms = { timeOptions: 0, schedule: null, milestones: [{ label: "Launch", options: 500, achievedOn: "2025-06-01" }], acceleration: null };
    expect(vestingWithTerms(terms, "2025-01-01", "2025-07-01").vested).toBe(0);
    expect(vestingWithTerms(terms, "2025-01-01", "2026-01-01").vested).toBe(500);
  });
});

describe("valuation alerts", () => {
  const v = (date: string, purpose: "esop" | "share_issue" | "fema", valuerType: "merchant_banker" | "registered_valuer" = "merchant_banker"): CapitalEntry => ({
    id: `cap_${date}`, kind: "valuation", entryDate: date,
    data: { fmvPerShareInr: 100, method: "dcf", valuer: "V", valuerType, purpose },
  });
  it("tracks 90-day and 180-day windows separately", () => {
    const a = valuationAlerts([v("2026-10-01", "esop")], "2026-12-03");
    const by = Object.fromEntries(a.map((x) => [x.kind, x]));
    expect(by.esop!.expiresOn).toBe("2027-03-30");
    expect(by.esop!.status).toBe("ok");
    expect(by.share_issue!.status).toBe("missing");
    const b = valuationAlerts([v("2026-09-20", "share_issue", "registered_valuer")], "2026-12-03");
    const byB = Object.fromEntries(b.map((x) => [x.kind, x]));
    expect(byB.fema!.status).toBe("expiring");
    expect(byB.fema!.daysLeft).toBe(16);
    expect(byB.esop!.status).toBe("missing");
    expect(valuationAlerts([v("2026-08-01", "fema")], "2026-12-03")[1]!.status).toBe("expired");
  });
});

import { buildCapTable } from "./captable";
import { exitWaterfall } from "./waterfall";
import { classReport, sweatAnnualLimitInr } from "./share-classes";

describe("warrants and SARs", () => {
  it("warrants count in fully diluted, cash-settled SARs do not", () => {
    const cap = buildCapTable([...table(), mk({ holder: "Lender", kind: "warrant", series: "Warrant 2026", shares: 50_000, strikeInr: 120 }), mk({ holder: "Ravi", holderType: "employee", kind: "sar", series: "SAR 2026", shares: 10_000, strikeInr: 50 })]);
    expect(cap.totalFd).toBe(850_000);
    expect(cap.totalIssued).toBe(700_000);
    expect(cap.warrantShares).toBe(50_000);
    expect(cap.phantomUnits).toBe(10_000);
  });
  it("in the waterfall warrants exercise only above strike and SARs settle in cash", () => {
    const inst = [mk({ holder: "F1", holderType: "founder", shares: 1_000 }), mk({ holder: "Lender", kind: "warrant", shares: 1_000, strikeInr: 100 }), mk({ holder: "Ravi", holderType: "employee", kind: "sar", shares: 100, strikeInr: 0 })];
    const low = exitWaterfall(inst, 100_000); // ₹100 a share before warrants: not worth exercising
    expect(low.payouts.find((p) => p.holder === "Lender")!.amountInr).toBe(0);
    const high = exitWaterfall(inst, 1_000_000);
    expect(high.payouts.find((p) => p.holder === "Lender")!.treatment).toBe("warrants exercised (net of strike)");
    expect(high.payouts.find((p) => p.holder === "Ravi")!.treatment).toBe("SARs cash settlement");
  });
});

describe("share classes", () => {
  const today = "2026-12-03";
  it("DVR shares change voting power and are checked against 74%", () => {
    const inst = [mk({ holder: "F1", series: "Equity", shares: 600 }), mk({ holder: "F2", series: "DVR", shares: 400 })];
    const r = classReport(inst, [{ series: "DVR", votesPerShare: 10, issuePriceInr: 10, calledUpInr: 10, paidUpInr: 10, sweat: false }], { faceValueInr: 10, incorporationYear: 2021, today });
    expect(r.totalVotes).toBe(4_600);
    expect(r.voting[0]!.holder).toBe("F2");
    expect(r.voting[0]!.votingPct).toBeCloseTo((4_000 / 4_600) * 100, 10);
    expect(r.voting[0]!.economicPct).toBe(40);
    expect(r.checks[0]!.ok).toBe(false);
  });
  it("partly-paid shares vote by paid-up share and show calls in arrears", () => {
    const inst = [mk({ holder: "A", series: "Equity", shares: 100 }), mk({ holder: "B", series: "Partly paid", shares: 100 })];
    const r = classReport(inst, [{ series: "Partly paid", votesPerShare: 1, issuePriceInr: 10, calledUpInr: 10, paidUpInr: 5, sweat: false }], { faceValueInr: 10, incorporationYear: 2021, today });
    expect(r.voting.find((v) => v.holder === "B")!.votes).toBe(50);
    expect(r.calls[0]).toMatchObject({ arrearsInr: 500, uncalledInr: 0, paidInr: 500 });
  });
  it("sweat equity limits: 50% for a young start-up, lock-in 3 years, annual cap", () => {
    const inst = [mk({ holder: "A", series: "Equity", shares: 700 }), mk({ holder: "CTO", series: "Sweat 2026", shares: 300 })];
    const r = classReport(inst, [{ series: "Sweat 2026", votesPerShare: 1, issuePriceInr: 10, calledUpInr: 10, paidUpInr: 10, sweat: true, sweatIssuedOn: "2026-06-01" }], { faceValueInr: 10, incorporationYear: 2021, today });
    expect(r.sweat[0]!.lockInUntil).toBe("2029-06-01");
    expect(r.checks[0]!.ok).toBe(true); // 30% ≤ 50%
    const old = classReport(inst, [{ series: "Sweat 2026", votesPerShare: 1, issuePriceInr: 10, calledUpInr: 10, paidUpInr: 10, sweat: true }], { faceValueInr: 10, incorporationYear: 2010, today });
    expect(old.checks[0]!.ok).toBe(false); // 30% > 25%
    expect(sweatAnnualLimitInr(1e8)).toBe(5e7);
    expect(sweatAnnualLimitInr(1e9)).toBe(1.5e8);
  });
});

describe("share classes edge", () => {
  it("one voting rate for every class is not DVR", () => {
    const r = classReport([mk({ holder: "A", series: "Equity", shares: 10 })], [{ series: "Equity", votesPerShare: 10, issuePriceInr: 10, calledUpInr: 10, paidUpInr: 10, sweat: false }], { faceValueInr: 10, incorporationYear: 2021, today: "2026-12-03" });
    expect(r.dvrVotingPct).toBe(0);
    expect(r.checks).toHaveLength(0);
  });
});
