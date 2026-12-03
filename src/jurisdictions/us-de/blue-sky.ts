import type { Rule } from "../types";
import { ruleAt } from "../rules";
import { S } from "./sources";

/**
 * State notice filings ("blue sky") for Rule 506 offerings, filed through NASAA's Electronic Filing Depository.
 *
 * Amounts are copied from the NASAA EFD Form D fee schedule "as of October 1, 2026" (read 2026-12-03). NASAA says
 * to check with each state for anything that may not be current, so every result is an estimate, and rows we could
 * not read with certainty return `verify`. Late fees and renewals are kept as the printed text.
 */

export type BlueSkyFee =
  | { kind: "none"; note: string }
  | { kind: "fixed"; amount: number }
  /** pct of the amount offered in the state, clamped to [min, max]. */
  | { kind: "pct-state"; pct: number; min: number; max: number }
  /** base plus pct of the amount offered in the state, the pct part capped. */
  | { kind: "base-plus-pct-state"; base: number; pct: number; pctMax: number }
  /** pct of the total offering amount reported on EDGAR, clamped to [min, max]. */
  | { kind: "pct-total"; pct: number; min: number; max: number }
  /** Tiers on the total offering amount reported on EDGAR: first tier whose `upTo` covers it. */
  | { kind: "tiers-total"; tiers: { upTo: number | null; amount: number }[] }
  | { kind: "verify"; note: string };

export interface BlueSkyRow {
  name: string;
  initial: BlueSkyFee;
  /** Late fee and its trigger, as printed. */
  late?: string;
  amendment?: string;
  renewal?: string;
}

const fixed = (amount: number): BlueSkyFee => ({ kind: "fixed", amount });

export const BLUE_SKY_ROWS: Record<string, BlueSkyRow> = {
  AL: { name: "Alabama", initial: fixed(300) },
  AK: { name: "Alaska", initial: fixed(600), renewal: "$600" },
  AZ: { name: "Arizona", initial: fixed(250) },
  AR: { name: "Arkansas", initial: { kind: "pct-state", pct: 0.1, min: 100, max: 500 }, late: "$500 more than 15 days after first sale in the state; $1,000 after 365 days", amendment: "0.1% of state offering, min $100, max $500", renewal: "$100" },
  CA: { name: "California", initial: fixed(300) },
  CO: { name: "Colorado", initial: fixed(50) },
  CT: { name: "Connecticut", initial: fixed(150) },
  DE: { name: "Delaware", initial: { kind: "pct-state", pct: 0.5, min: 200, max: 1_000 }, late: "More than 15 days after first sale in the state: 0.5% of state offering, max $1,000" },
  DC: { name: "District of Columbia", initial: fixed(250), late: "Up to $10,000 per violation", amendment: "Contact the DC regulator for material changes", renewal: "$250" },
  FL: { name: "Florida", initial: { kind: "none", note: "Florida does not require a Form D notice filing." } },
  GA: { name: "Georgia", initial: fixed(260), renewal: "$100 plus $10 processing fee" },
  HI: { name: "Hawaii", initial: fixed(100) },
  ID: { name: "Idaho", initial: fixed(50) },
  IL: { name: "Illinois", initial: fixed(100), renewal: "$100" },
  IN: { name: "Indiana", initial: { kind: "verify", note: "The matrix prints 'No Fee'; confirm with the Indiana Securities Division whether a notice is required." } },
  IA: { name: "Iowa", initial: fixed(100), late: "$250 more than 15 days after first sale in the state" },
  KS: { name: "Kansas", initial: fixed(0) },
  KY: { name: "Kentucky", initial: fixed(250) },
  LA: { name: "Louisiana", initial: fixed(300) },
  ME: { name: "Maine", initial: fixed(300), late: "$500 more than 15 days after first sale in the state" },
  MD: { name: "Maryland", initial: fixed(100), late: "$150 more than 15 days after first sale in the state" },
  MA: { name: "Massachusetts", initial: { kind: "tiers-total", tiers: [{ upTo: 2_000_000, amount: 250 }, { upTo: 7_500_000, amount: 500 }, { upTo: null, amount: 750 }] } },
  MI: { name: "Michigan", initial: fixed(100) },
  MN: { name: "Minnesota", initial: { kind: "base-plus-pct-state", base: 100, pct: 0.1, pctMax: 200 }, amendment: "0.1% of increase in offering, max $199", renewal: "0.1% of increase in offering, max $199" },
  MS: { name: "Mississippi", initial: fixed(300), late: "More than 15 days: 1% of amount sold in the state, max $5,000", renewal: "$300" },
  MO: { name: "Missouri", initial: fixed(100), late: "$50 more than 15 days after first sale" },
  MT: { name: "Montana", initial: { kind: "verify", note: "$200 up to $100,000 offered in the state, then $200 plus 0.1%; the printed maximum is unclear ($800 or $1,000)." } },
  NE: { name: "Nebraska", initial: fixed(200), late: "$200 more than 15 days after first sale" },
  NV: { name: "Nevada", initial: fixed(500), renewal: "$500" },
  NH: { name: "New Hampshire", initial: fixed(500), late: "$500 at 16-90 days; $1,000 at 91-365 days" },
  NJ: { name: "New Jersey", initial: fixed(750) },
  NM: { name: "New Mexico", initial: fixed(350), late: "$700 at 16-25 days; $1,050 after 25 days" },
  NY: { name: "New York", initial: { kind: "tiers-total", tiers: [{ upTo: 500_000, amount: 300 }, { upTo: null, amount: 1_200 }] }, amendment: "$30", renewal: "Every four years, same as the initial fee" },
  NC: { name: "North Carolina", initial: fixed(350) },
  ND: { name: "North Dakota", initial: fixed(100), late: "$250", renewal: "$100 ($250 late)" },
  OH: { name: "Ohio", initial: fixed(100), late: "$100 more than 15 days after first sale" },
  OK: { name: "Oklahoma", initial: fixed(250), late: "$250" },
  OR: { name: "Oregon", initial: fixed(250), amendment: "$100 for an amendment that increases the offering amount" },
  PA: { name: "Pennsylvania", initial: fixed(525) },
  PR: { name: "Puerto Rico", initial: { kind: "pct-state", pct: 0.2, min: 350, max: 1_500 }, renewal: "0.2% of offering, $350-$1,500" },
  RI: { name: "Rhode Island", initial: fixed(300) },
  SC: { name: "South Carolina", initial: fixed(300), renewal: "$300" },
  SD: { name: "South Dakota", initial: fixed(250), late: "$275 more than 15 days after first sale" },
  TN: { name: "Tennessee", initial: fixed(500), late: "$1,000 after 31 days; $1,500 a year plus $125 a month after 366 days", renewal: "$100" },
  TX: { name: "Texas", initial: { kind: "pct-total", pct: 0.1, min: 0, max: 500 }, amendment: "0.1% of offering, max $500" },
  VI: { name: "U.S. Virgin Islands", initial: fixed(1_500), late: "$3,000 more than 15 days", amendment: "$50", renewal: "$50 ($100 more than 9 days late)" },
  UT: { name: "Utah", initial: { kind: "tiers-total", tiers: [{ upTo: 500_000, amount: 0 }, { upTo: null, amount: 100 }] }, late: "$500 more than 15 days, instead of the notice fee" },
  VT: { name: "Vermont", initial: fixed(820), renewal: "$820" },
  VA: { name: "Virginia", initial: fixed(250), late: "$250 at 16-90 days; $500 at 90-182 days; $750 after 182 days" },
  WA: { name: "Washington", initial: fixed(300) },
  WV: { name: "West Virginia", initial: fixed(125), late: "Late fees apply more than 15 days after first sale (amount to verify with the state)" },
  WI: { name: "Wisconsin", initial: fixed(200), late: "$200 more than 15 days" },
  WY: { name: "Wyoming", initial: fixed(200) },
};

export const BLUE_SKY: Rule<{ rows: Record<string, BlueSkyRow>; efdSystemFee: number }>[] = [
  {
    value: { rows: BLUE_SKY_ROWS, efdSystemFee: 160 },
    effectiveFrom: "2026-10-01",
    source: S.nasaaFeeMatrix,
    note: "NASAA EFD Form D fee schedule as of 1 Oct 2026. EFD charges a $160 system fee once per initial notice filing (no fee for amendments or renewals).",
  },
];

export interface BlueSkyResult {
  state: string;
  required: boolean;
  /** State fee in USD, or null when it must be checked with the state. */
  amount: number | null;
  /** EFD system fee charged once per initial filing (not per state). */
  efdSystemFee: number;
  certainty: "estimate" | "verify";
  basis: string;
  late?: string;
  renewal?: string;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Initial Rule 506 notice fee for one state. `stateOffering` is the amount offered to investors in that state;
 * `totalOffering` the total offering amount reported on Form D. Due within 15 days after the first sale in the
 * state in most states (see the late-fee text).
 */
export function blueSkyNoticeFee(state: string, amounts: { stateOffering: number; totalOffering: number }, on = "2026-12-03"): BlueSkyResult {
  const rule = ruleAt(BLUE_SKY, on) ?? BLUE_SKY[BLUE_SKY.length - 1]!;
  const st = state.toUpperCase();
  const row = rule.value.rows[st];
  const efd = rule.value.efdSystemFee;
  if (!row) return { state: st, required: true, amount: null, efdSystemFee: efd, certainty: "verify", basis: "No fee row for this jurisdiction. Check with the state securities regulator." };
  const base = { state: st, efdSystemFee: efd, late: row.late, renewal: row.renewal };
  const f = row.initial;
  const basisSrc = "NASAA EFD fee schedule (1 Oct 2026); confirm with the state before filing.";
  switch (f.kind) {
    case "none":
      return { ...base, required: false, amount: 0, certainty: "estimate", basis: f.note };
    case "verify":
      return { ...base, required: true, amount: null, certainty: "verify", basis: f.note };
    case "fixed":
      return { ...base, required: true, amount: f.amount, certainty: "estimate", basis: basisSrc };
    case "pct-state":
      return { ...base, required: true, amount: round2(clamp((amounts.stateOffering * f.pct) / 100, f.min, f.max)), certainty: "estimate", basis: `${f.pct}% of the amount offered in the state, min $${f.min}, max $${f.max}. ${basisSrc}` };
    case "base-plus-pct-state":
      return { ...base, required: true, amount: round2(f.base + Math.min(f.pctMax, (amounts.stateOffering * f.pct) / 100)), certainty: "estimate", basis: `$${f.base} plus ${f.pct}% of the amount offered in the state (max $${f.pctMax}). ${basisSrc}` };
    case "pct-total":
      return { ...base, required: true, amount: round2(clamp((amounts.totalOffering * f.pct) / 100, f.min, f.max)), certainty: "estimate", basis: `${f.pct}% of the total offering, max $${f.max}. ${basisSrc}` };
    case "tiers-total": {
      const t = f.tiers.find((x) => x.upTo === null || amounts.totalOffering <= x.upTo)!;
      return { ...base, required: true, amount: t.amount, certainty: "estimate", basis: `Tiered on the total offering amount. ${basisSrc}` };
    }
  }
}
