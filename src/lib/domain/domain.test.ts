import { describe, expect, it } from "vitest";
import { buildCapTable } from "./captable";
import { modelRound } from "./round";
import { exitWaterfall, exitWaterfallScenarios } from "./waterfall";
import { money, price, roundTo, wholeSharesDown } from "./math";
import type { Instrument } from "./types";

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

const base = () => [
  mk({ holder: "F1", holderType: "founder", shares: 600_000 }),
  mk({ holder: "F2", holderType: "founder", shares: 300_000 }),
  mk({ holder: "ESOP Pool (Unallocated)", holderType: "pool", kind: "esop_pool", shares: 100_000 }),
];

const round = {
  preMoneyInr: 90_000_000,
  investmentInr: 10_000_000,
  targetPoolPct: 0,
  investorName: "VC",
  seriesLabel: "Series A",
  convertNotes: true,
};

describe("rounding & math", () => {
  it("rounds half away from zero and enforces whole shares down", () => {
    expect(roundTo(1.005, 2)).toBe(1.01);
    expect(roundTo(-2.5, 0)).toBe(-3);
    expect(money(123.455)).toBe(123.46);
    expect(price(12.34565)).toBe(12.3457);
    expect(wholeSharesDown(100.999)).toBe(100);
    expect(wholeSharesDown(100.0)).toBe(100);
    expect(() => roundTo(NaN, 2)).toThrow();
    expect(() => roundTo(Infinity, 2)).toThrow();
  });
});

describe("cap table", () => {
  it("computes fully diluted ownership with CCPS as-converted, ESOP vested/unvested/unallocated, and excludes notes/phantom", () => {
    const t = buildCapTable([
      ...base(),
      mk({ holder: "VC", kind: "ccps", shares: 100_000, conversionRatio: 2, investedInr: 20_000_000 }),
      mk({ holder: "Emp", holderType: "employee", kind: "esop_grant", shares: 100_000, vestedShares: 60_000, strikeInr: 10 }),
      mk({ kind: "isafe", investedInr: 5_000_000 }),
      mk({ kind: "phantom", shares: 5_000 }),
      mk({ kind: "rev_share", investedInr: 10_000_000, liqMultiple: 1.5, paidToDateInr: 3_000_000 }),
    ]);
    expect(t.totalFd).toBe(1_300_000);
    expect(t.totalIssued).toBe(1_100_000);
    expect(t.unallocatedPool).toBe(100_000);
    expect(t.grantedOptions).toBe(100_000);
    expect(t.vestedOptions).toBe(60_000);
    expect(t.unvestedOptions).toBe(40_000);
    expect(t.totalEsopPool).toBe(200_000);
    expect(t.holdings.find((h) => h.holder === "VC")?.fdPct).toBeCloseTo((200_000 / 1_300_000) * 100, 3);
    expect(t.unconvertedNotes).toHaveLength(1);
    expect(t.unconvertedNotesInr).toBe(5_000_000);
    expect(t.phantomUnits).toBe(5_000);
    expect(t.revShareRemainingInr).toBe(12_000_000);
  });
});

describe("round modeler", () => {
  it("dilutes by investment / post-money with no pool or notes", () => {
    const r = modelRound(base(), round);
    expect(r.pricePerShareInr).toBe(90);
    expect(r.newInvestorShares).toBe(111_111);
    expect(r.investorPct).toBeCloseTo(10, 2);
    const f1 = r.holdings.find((h) => h.holder === "F1")!;
    expect(f1.beforePct).toBeCloseTo(60, 6);
    expect(f1.afterPct).toBeCloseTo(54, 1);
  });

  it("expands pool to hit target in pre-money (existing holders bear 100% of shuffle)", () => {
    const r = modelRound(base(), { ...round, targetPoolPct: 15, poolTiming: "pre_money" });
    expect(r.poolTiming).toBe("pre_money");
    expect(r.poolPctPost).toBeGreaterThan(14.99);
    expect(r.poolPctPost).toBeLessThan(15.05);
    expect(r.poolTopUpShares).toBeGreaterThan(0);
    expect(r.investorPct).toBeCloseTo(10, 1);
    expect(r.pricePerShareInr).toBeLessThan(90);
  });

  it("expands pool in post-money (founders retain more equity than pre-money shuffle)", () => {
    const pre = modelRound(base(), { ...round, targetPoolPct: 15, poolTiming: "pre_money" });
    const post = modelRound(base(), { ...round, targetPoolPct: 15, poolTiming: "post_money" });
    expect(post.poolTiming).toBe("post_money");
    expect(post.pricePerShareInr).toBe(90); // price struck before pool top-up
    expect(post.poolPctPost).toBeGreaterThan(14.99);
    expect(post.poolPctPost).toBeLessThan(15.05);
    // In post-money expansion, investor also dilutes slightly and founders keep higher %
    expect(post.investorPct).toBeLessThan(pre.investorPct);
    const f1Pre = pre.holdings.find((h) => h.holder === "F1")!;
    const f1Post = post.holdings.find((h) => h.holder === "F1")!;
    expect(f1Post.afterPct).toBeGreaterThan(f1Pre.afterPct);
    expect(post.holdings.reduce((a, h) => a + h.afterShares, 0)).toBe(post.postFd);
  });

  it("does not top up when pool already exceeds target", () => {
    const r = modelRound(base(), { ...round, targetPoolPct: 5 });
    expect(r.poolTopUpShares).toBe(0);
    expect(r.warnings.join(" ")).toMatch(/meets or exceeds/);
  });

  it("converts iSAFE at cap when cap is better than round price", () => {
    const r = modelRound(
      [...base(), mk({ holder: "Angel", kind: "isafe", investedInr: 5_000_000, capInr: 50_000_000 })],
      round,
    );
    const c = r.convertedNotes[0]!;
    expect(c.basis).toBe("valuation cap");
    expect(c.conversionPriceInr).toBe(50);
    expect(c.sharesIssued).toBe(100_000);
  });

  it("converts CCD with accrued interest and discount", () => {
    const r = modelRound(
      [
        ...base(),
        mk({ holder: "Lender", kind: "ccd", investedInr: 10_000_000, interestPct: 10, accruedYears: 1, discountPct: 20 }),
      ],
      round,
    );
    const c = r.convertedNotes[0]!;
    expect(c.amountConvertedInr).toBe(11_000_000);
    expect(c.basis).toBe("round price discount");
    expect(c.sharesIssued).toBeGreaterThan(0);
    expect(r.pricePerShareInr).toBeLessThan(90);
  });

  it("leaves notes unconverted when disabled", () => {
    const r = modelRound([...base(), mk({ kind: "isafe", investedInr: 1e6, capInr: 1e7 })], {
      ...round,
      convertNotes: false,
    });
    expect(r.convertedNotes).toHaveLength(0);
    expect(r.warnings.join(" ")).toMatch(/NOT converted/);
  });

  it("handles zero investment and rejects invalid inputs", () => {
    const r = modelRound(base(), { ...round, investmentInr: 0 });
    expect(r.newInvestorShares).toBe(0);
    expect(() => modelRound(base(), { ...round, preMoneyInr: 0 })).toThrow();
    expect(() => modelRound(base(), { ...round, targetPoolPct: 60 })).toThrow();
    expect(() => modelRound([], round)).toThrow();
  });

  it("post FD shares reconcile with holdings", () => {
    const r = modelRound(base(), { ...round, targetPoolPct: 10 });
    expect(r.holdings.reduce((a, h) => a + h.afterShares, 0)).toBe(r.postFd);
    expect(r.holdings.reduce((a, h) => a + h.afterPct, 0)).toBeCloseTo(100, 6);
  });
});

describe("exit waterfall", () => {
  const withPref = (o: Partial<Instrument>) => [
    mk({ holder: "F", holderType: "founder", shares: 900_000 }),
    mk({ holder: "VC", kind: "ccps", series: "A", shares: 100_000, investedInr: 100_000_000, ...o }),
  ];
  const amt = (r: ReturnType<typeof exitWaterfall>, h: string) => r.payouts.find((p) => p.holder === h)!.amountInr;

  it("non-participating takes preference below conversion point", () => {
    const r = exitWaterfall(withPref({}), 150_000_000);
    expect(amt(r, "VC")).toBe(100_000_000);
    expect(amt(r, "F")).toBe(50_000_000);
  });

  it("non-participating converts above conversion point", () => {
    const r = exitWaterfall(withPref({}), 2_000_000_000);
    expect(amt(r, "VC")).toBe(200_000_000);
    expect(r.payouts.find((p) => p.holder === "VC")!.treatment).toBe("converts to equity");
  });

  it("participating gets preference plus pro-rata", () => {
    const r = exitWaterfall(withPref({ participating: true }), 200_000_000);
    expect(amt(r, "VC")).toBe(110_000_000);
    expect(amt(r, "F")).toBe(90_000_000);
  });

  it("participation cap limits payout, then conversion beats cap", () => {
    const capped = withPref({ participating: true, participationCapMultiple: 1.5 });
    // Below cap: 100M pref + 10% of 300M residual = 130M
    expect(amt(exitWaterfall(capped, 400_000_000), "VC")).toBe(130_000_000);
    // Above cap (100M + 10% of 700M = 170M > 150M cap) while as-converted (80M) < 150M => capped at 150M
    expect(amt(exitWaterfall(capped, 800_000_000), "VC")).toBe(150_000_000);
    // High exit: as-converted (200M) beats 150M cap => converts
    expect(amt(exitWaterfall(capped, 2_000_000_000), "VC")).toBe(200_000_000);
  });

  it("shortfall: pays by seniority", () => {
    const inst = [
      mk({ holder: "F", holderType: "founder", shares: 800_000 }),
      mk({ holder: "A", kind: "ccps", shares: 100_000, investedInr: 60_000_000, seniority: 2 }),
      mk({ holder: "B", kind: "ccps", shares: 100_000, investedInr: 80_000_000, seniority: 1 }),
    ];
    const r = exitWaterfall(inst, 100_000_000);
    expect(amt(r, "B")).toBe(80_000_000);
    expect(amt(r, "A")).toBe(20_000_000);
    expect(amt(r, "F")).toBe(0);
  });

  it("pari passu shortfall is pro rata to preference", () => {
    const inst = [
      mk({ holder: "A", kind: "ccps", shares: 1, investedInr: 60 }),
      mk({ holder: "B", kind: "ccps", shares: 1, investedInr: 40 }),
    ];
    const r = exitWaterfall(inst, 50);
    expect(amt(r, "A")).toBe(30);
    expect(amt(r, "B")).toBe(20);
  });

  it("options pay net of strike only when in the money; phantom is cash-settled", () => {
    const inst = [
      mk({ holder: "F", holderType: "founder", shares: 900_000 }),
      mk({ holder: "Emp", holderType: "employee", kind: "esop_grant", shares: 100_000, strikeInr: 10 }),
      mk({ holder: "Ph", holderType: "advisor", kind: "phantom", shares: 10_000, strikeInr: 10 }),
    ];
    const r = exitWaterfall(inst, 20_000_000);
    expect(amt(r, "Emp")).toBeGreaterThan(0);
    expect(amt(r, "Ph")).toBeGreaterThan(0);
    const low = exitWaterfall(inst, 5_000_000);
    expect(amt(low, "Emp")).toBe(0);
    expect(amt(low, "F")).toBe(5_000_000);
  });

  it("pays revenue-share obligations first and handles zero exit", () => {
    const inst = [
      mk({ holder: "F", holderType: "founder", shares: 1000 }),
      mk({ holder: "RS", kind: "rev_share", investedInr: 1000, liqMultiple: 2, paidToDateInr: 500 }),
    ];
    const r = exitWaterfall(inst, 2000);
    expect(amt(r, "RS")).toBe(1500);
    expect(amt(r, "F")).toBe(500);
    const z = exitWaterfall(inst, 0);
    expect(z.distributedInr).toBe(0);
    expect(() => exitWaterfall(inst, -1)).toThrow();
  });

  it("distributes total proceeds (within paise rounding) and computes multi-scenario matrix", () => {
    const inst = withPref({ participating: true });
    const r = exitWaterfall(inst, 123_456_789);
    expect(Math.abs(r.roundingResidualInr)).toBeLessThan(0.1);
    const scenarios = exitWaterfallScenarios(inst, [50_000_000, 200_000_000, 1_000_000_000]);
    expect(scenarios).toHaveLength(3);
    expect(scenarios[0]!.founderPayoutInr).toBe(0);
    expect(scenarios[2]!.founderPayoutInr).toBeGreaterThan(scenarios[1]!.founderPayoutInr);
  });
});
