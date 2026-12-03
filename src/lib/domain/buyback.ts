import { largestRemainder } from "./prorata";
import { assertNonNeg, money } from "./math";

/**
 * ESOP liquidity programme: the company (buyback, s.68) or an investor (secondary) buys vested shares or
 * options from employees at a set price, up to a budget.
 *
 * Each employee may sell up to `maxSellPct` of what they hold vested. If offers exceed the budget, every
 * seller is cut back pro rata (largest remainder, whole shares).
 * For a company buyback the s.68 limits are checked: the buyback must not exceed 25% of paid-up capital plus
 * free reserves (10% if only the board approves), equity shares bought in a year at most 25% of paid-up equity,
 * and debt at most twice capital plus free reserves afterwards. Since 1 April 2026 shareholders are taxed on
 * buyback money as capital gains (promoters pay more); options cashed out are salary for the employee.
 */
export interface LiquidityParticipant {
  holder: string;
  vestedShares: number;
  /** Shares the employee wants to sell. */
  offered: number;
}

export interface LiquidityInput {
  pricePerShareInr: number;
  budgetInr: number;
  maxSellPct: number;
  participants: LiquidityParticipant[];
  buyer: "company" | "investor";
  /** Company buyback only. */
  paidUpCapitalInr?: number;
  freeReservesInr?: number;
  paidUpEquityShares?: number;
  debtInr?: number;
  specialResolution?: boolean;
}

export interface LiquidityRow {
  holder: string;
  eligible: number;
  offered: number;
  accepted: number;
  proceedsInr: number;
}

export interface LiquidityResult {
  rows: LiquidityRow[];
  sharesBought: number;
  spendInr: number;
  prorated: boolean;
  checks: { label: string; ok: boolean }[];
}

export function liquidityProgramme(i: LiquidityInput): LiquidityResult {
  assertNonNeg("pricePerShareInr", i.pricePerShareInr);
  assertNonNeg("budgetInr", i.budgetInr);
  if (!(i.pricePerShareInr > 0)) throw new RangeError("Enter a price per share");
  const cap = Math.min(100, Math.max(0, i.maxSellPct)) / 100;
  const asks = i.participants.map((p) => {
    const eligible = Math.floor(p.vestedShares * cap + 1e-9);
    return { p, eligible, ask: Math.max(0, Math.min(p.offered, eligible)) };
  });
  const totalAsk = asks.reduce((a, x) => a + x.ask, 0);
  const budgetShares = Math.floor(i.budgetInr / i.pricePerShareInr + 1e-9);
  const prorated = totalAsk > budgetShares;
  let accepted = asks.map((x) => x.ask);
  if (prorated) {
    const alloc = largestRemainder(accepted, budgetShares);
    // Largest remainder can never give someone more than they asked for when total > budget.
    accepted = alloc.map((a, k) => Math.min(a, asks[k]!.ask));
  }
  const rows = asks.map((x, k) => ({
    holder: x.p.holder,
    eligible: x.eligible,
    offered: x.p.offered,
    accepted: accepted[k]!,
    proceedsInr: money(accepted[k]! * i.pricePerShareInr),
  }));
  const sharesBought = rows.reduce((a, r) => a + r.accepted, 0);
  const spendInr = money(sharesBought * i.pricePerShareInr);
  const checks: LiquidityResult["checks"] = [];
  if (i.buyer === "company") {
    const base = (i.paidUpCapitalInr ?? 0) + (i.freeReservesInr ?? 0);
    const limitPct = i.specialResolution ? 25 : 10;
    checks.push({ label: `Within ${limitPct}% of paid-up capital and free reserves (${i.specialResolution ? "special resolution" : "board only"})`, ok: spendInr <= (base * limitPct) / 100 + 0.005 });
    if (i.paidUpEquityShares) checks.push({ label: "At most 25% of paid-up equity shares this year", ok: sharesBought <= i.paidUpEquityShares * 0.25 });
    if (i.debtInr !== undefined) {
      const after = base - spendInr;
      checks.push({ label: "Debt at most twice capital and free reserves afterwards", ok: after > 0 && i.debtInr <= 2 * after });
    }
    checks.push({ label: "Paid out of free reserves, securities premium or a fresh issue of other securities", ok: (i.freeReservesInr ?? 0) >= spendInr });
  }
  return { rows, sharesBought, spendInr, prorated, checks };
}
