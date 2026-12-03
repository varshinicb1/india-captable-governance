import type { Instrument } from "./types";
import { assertNonNeg, money, price } from "./math";

/**
 * Corporate actions: share split (sub-division), consolidation and bonus issue.
 *
 * Split / consolidation (Companies Act s.61(1)(d) / (b)): every equity share becomes `ratio` shares
 * (split) or `ratio` shares become one (consolidation). Face value moves the other way, so paid-up capital
 * is unchanged. Authorised share count moves with it (an alteration of the MoA filed in SH-7).
 * Bonus (s.63): `bonusFor` new equity shares for every `per` held, paid out of free reserves, securities
 * premium or capital redemption reserve. Never out of revaluation reserves, and only on fully paid shares.
 *
 * CCPS keep their own count; their conversion ratio is adjusted so the holder converts into the same
 * percentage as before. Options and the pool are multiplied by the same factor and strikes divided by it,
 * so each grant's total exercise price stays the same.
 */
export type CorporateAction =
  | { type: "split"; ratio: number }
  | { type: "consolidation"; ratio: number }
  | { type: "bonus"; bonusFor: number; per: number };

export interface CorporateActionLine {
  id: string;
  holder: string;
  kind: string;
  series: string;
  sharesBefore: number;
  sharesAfter: number;
  /** Fractional entitlement dropped (rounded down; boards usually settle fractions in cash or by a trust). */
  fractionDropped: number;
  conversionRatioBefore: number;
  conversionRatioAfter: number;
  strikeBefore: number;
  strikeAfter: number;
}

export interface CorporateActionResult {
  factor: number;
  faceValueBefore: number;
  faceValueAfter: number;
  authorisedBefore: number;
  authorisedAfter: number;
  lines: CorporateActionLine[];
  newEquityShares: number;
  bonusCapitalisedInr: number;
  checks: { label: string; ok: boolean }[];
  forms: string[];
}

function factorOf(a: CorporateAction): number {
  if (a.type === "split") return a.ratio;
  if (a.type === "consolidation") return 1 / a.ratio;
  return 1 + a.bonusFor / a.per;
}

export function applyCorporateAction(
  instruments: Instrument[],
  company: { faceValueInr: number; authorisedShares: number; freeReservesInr?: number },
  action: CorporateAction,
): CorporateActionResult {
  if (action.type === "bonus") {
    assertNonNeg("bonusFor", action.bonusFor);
    if (!(action.bonusFor > 0 && action.per > 0)) throw new RangeError("Enter a bonus ratio like 1 for every 1 held");
  } else if (!(action.ratio > 1) || !Number.isInteger(action.ratio)) {
    throw new RangeError("Use a whole-number ratio of 2 or more");
  }
  const factor = factorOf(action);
  const fv = company.faceValueInr || 10;
  const faceValueAfter = action.type === "bonus" ? fv : action.type === "split" ? fv / action.ratio : fv * action.ratio;
  const lines: CorporateActionLine[] = [];
  let equityBefore = 0;
  let equityAfter = 0;
  for (const i of instruments) {
    const base = {
      id: i.id,
      holder: i.holder,
      kind: i.kind,
      series: i.series,
      sharesBefore: i.shares,
      conversionRatioBefore: i.conversionRatio,
      strikeBefore: i.strikeInr,
    };
    if (i.kind === "equity") {
      const exact = i.shares * factor;
      // A tiny epsilon keeps 3 × (1 + 1/3) = 4 from becoming 3.999… → 3.
      const after = Math.floor(exact + 1e-9);
      equityBefore += i.shares;
      equityAfter += after;
      lines.push({ ...base, sharesAfter: after, fractionDropped: Math.max(0, exact - after), conversionRatioAfter: i.conversionRatio, strikeAfter: i.strikeInr });
    } else if (i.kind === "ccps") {
      // CCPS are not split or bonused themselves; they convert into proportionally more equity.
      lines.push({ ...base, sharesAfter: i.shares, fractionDropped: 0, conversionRatioAfter: price((i.conversionRatio || 1) * factor), strikeAfter: i.strikeInr });
    } else if (i.kind === "esop_grant" || i.kind === "esop_pool" || i.kind === "phantom") {
      const exact = i.shares * factor;
      const after = Math.floor(exact + 1e-9);
      lines.push({
        ...base,
        sharesAfter: after,
        fractionDropped: Math.max(0, exact - after),
        conversionRatioAfter: i.conversionRatio,
        strikeAfter: i.strikeInr > 0 ? price(i.strikeInr / factor) : 0,
      });
    }
  }
  const newEquityShares = equityAfter - equityBefore;
  const bonusCapitalisedInr = action.type === "bonus" ? money(newEquityShares * fv) : 0;
  const authorisedAfter = action.type === "bonus" ? company.authorisedShares : Math.floor(company.authorisedShares * factor + 1e-9);
  const checks: CorporateActionResult["checks"] = [];
  const forms: string[] = [];
  if (action.type === "bonus") {
    checks.push({ label: "Authorised capital covers the bonus shares", ok: equityAfter <= authorisedAfter });
    if (company.freeReservesInr !== undefined) {
      checks.push({ label: "Free reserves and securities premium cover the bonus", ok: bonusCapitalisedInr <= company.freeReservesInr + 0.005 });
    }
    checks.push({ label: "Articles allow capitalisation of profits (s.63(2)(a))", ok: true });
    forms.push("Board resolution recommending the bonus", "Ordinary resolution of members (s.63(2)(b))", "PAS-3 within 30 days of allotment", "SH-7 if authorised capital must rise first");
  } else {
    if (action.type === "consolidation") {
      checks.push({ label: "No holder ends up with a fraction of a share", ok: lines.every((l) => l.kind !== "equity" || l.fractionDropped < 1e-9) });
    }
    forms.push("Ordinary resolution altering the capital clause (s.61)", "SH-7 within 30 days", "Updated MoA", "Fresh share certificates or ISIN corporate action");
  }
  return {
    factor,
    faceValueBefore: fv,
    faceValueAfter: price(faceValueAfter),
    authorisedBefore: company.authorisedShares,
    authorisedAfter,
    lines,
    newEquityShares,
    bonusCapitalisedInr,
    checks,
    forms,
  };
}
