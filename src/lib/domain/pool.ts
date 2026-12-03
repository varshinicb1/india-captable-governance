import type { Instrument } from "./types";
import { buildCapTable } from "./captable";
import { assertNonNeg } from "./math";

/**
 * ESOP pool headroom and top-up.
 * Top-up to reach a target unallocated pool t of fully diluted shares (existing holders bear it):
 *   (U + x) / (FD + x) = t  ⇒  x = (t·FD − U) / (1 − t), rounded up to whole shares.
 * A larger pool needs a special resolution of members (s.62(1)(b), Rule 12(1)), and enough authorised capital.
 */
export interface PoolHealth {
  totalPool: number;
  granted: number;
  unallocated: number;
  totalFd: number;
  poolPctFd: number;
  unallocatedPctFd: number;
  usedPct: number;
  plannedGrants: number;
  shortfall: number;
  monthsLeft: number | null;
  level: "ok" | "low" | "out";
  messages: string[];
}

export function poolHealth(
  instruments: Instrument[],
  plan: { plannedGrants: number; monthlyGrantRate?: number; lowThresholdPct?: number } = { plannedGrants: 0 },
): PoolHealth {
  assertNonNeg("plannedGrants", plan.plannedGrants);
  const cap = buildCapTable(instruments);
  const totalPool = cap.totalEsopPool;
  const unallocated = cap.unallocatedPool;
  const usedPct = totalPool > 0 ? (cap.grantedOptions / totalPool) * 100 : 0;
  const shortfall = Math.max(0, plan.plannedGrants - unallocated);
  const rate = plan.monthlyGrantRate ?? 0;
  const monthsLeft = rate > 0 ? Math.floor(unallocated / rate) : null;
  const low = plan.lowThresholdPct ?? 20;
  const messages: string[] = [];
  let level: PoolHealth["level"] = "ok";
  if (totalPool === 0) {
    level = "out";
    messages.push("There is no ESOP pool yet. Create one with a special resolution before granting options.");
  } else if (unallocated <= 0) {
    level = "out";
    messages.push("The pool is fully granted. Top it up before the next grant.");
  } else if (shortfall > 0) {
    level = "low";
    messages.push(`Planned grants need ${shortfall.toLocaleString("en-IN")} more options than the pool has left.`);
  } else if ((unallocated / totalPool) * 100 < low) {
    level = "low";
    messages.push(`Only ${((unallocated / totalPool) * 100).toFixed(1)}% of the pool is left to grant.`);
  }
  if (monthsLeft !== null && monthsLeft < 6) {
    if (level === "ok") level = "low";
    messages.push(`At the current pace the pool runs out in about ${monthsLeft} month${monthsLeft === 1 ? "" : "s"}.`);
  }
  return {
    totalPool,
    granted: cap.grantedOptions,
    unallocated,
    totalFd: cap.totalFd,
    poolPctFd: cap.totalFd > 0 ? (totalPool / cap.totalFd) * 100 : 0,
    unallocatedPctFd: cap.totalFd > 0 ? (unallocated / cap.totalFd) * 100 : 0,
    usedPct,
    plannedGrants: plan.plannedGrants,
    shortfall,
    monthsLeft,
    level,
    messages,
  };
}

/** Shares to add to the pool so unallocated options are `targetPct` of fully diluted shares afterwards. */
export function poolTopUp(instruments: Instrument[], targetPct: number): { topUp: number; unallocatedAfterPct: number; fdAfter: number } {
  if (!(targetPct >= 0 && targetPct < 50)) throw new RangeError("Target must be between 0% and 50%");
  const cap = buildCapTable(instruments);
  const t = targetPct / 100;
  const exact = (t * cap.totalFd - cap.unallocatedPool) / (1 - t);
  const topUp = exact > 1e-9 ? Math.ceil(exact - 1e-9) : 0;
  const fdAfter = cap.totalFd + topUp;
  return { topUp, unallocatedAfterPct: fdAfter > 0 ? ((cap.unallocatedPool + topUp) / fdAfter) * 100 : 0, fdAfter };
}
