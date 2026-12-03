import { assertNonNeg } from "./math";

/**
 * Leaver handling for an ESOP grant (Companies (Share Capital and Debentures) Rules 2014, Rule 12).
 *
 * - Resignation or termination (good leaver): unvested options lapse; vested options can be exercised
 *   within the window the scheme sets, after which they lapse too.
 * - Bad leaver (termination for misconduct, as the scheme defines it): usually every unexercised option
 *   lapses, vested included. Schemes differ, so it is a setting.
 * - Death or permanent incapacity (Rule 12(8)): every granted option vests at once and can be exercised by
 *   the employee or the legal heirs.
 * - Retirement or superannuation: options keep vesting as the scheme says.
 * Lapsed options go back to the unallocated pool so they can be granted again.
 */
export type LeaverType = "good" | "bad" | "death" | "incapacity" | "retirement";

export const LEAVER_LABEL: Record<LeaverType, string> = {
  good: "Resigned or let go (good leaver)",
  bad: "Dismissed for cause (bad leaver)",
  death: "Death",
  incapacity: "Permanent incapacity",
  retirement: "Retirement",
};

export interface LeaverInput {
  granted: number;
  vestedAtLeaving: number;
  exercised: number;
  leavingDate: string;
  type: LeaverType;
  /** Months to exercise vested options after leaving (good leaver). */
  exerciseWindowMonths: number;
  /** Bad leavers lose vested options too (most Indian schemes). */
  badLeaverForfeitsVested: boolean;
}

export interface LeaverResult {
  keepExercisable: number;
  lapseNow: number;
  lapseIfNotExercised: number;
  returnToPoolNow: number;
  exerciseBy: string | null;
  note: string;
}

function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const t = m - 1 + months;
  const year = y + Math.floor(t / 12);
  const month = ((t % 12) + 12) % 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(d, last))).toISOString().slice(0, 10);
}

export function leaverOutcome(i: LeaverInput): LeaverResult {
  assertNonNeg("granted", i.granted);
  assertNonNeg("vestedAtLeaving", i.vestedAtLeaving);
  assertNonNeg("exercised", i.exercised);
  if (i.exercised > i.granted) throw new RangeError("Exercised options cannot exceed the grant");
  const vested = Math.min(i.granted, i.vestedAtLeaving);
  const unexercised = i.granted - i.exercised;
  const vestedUnexercised = Math.max(0, vested - i.exercised);
  const unvested = unexercised - vestedUnexercised;
  const window = Math.max(0, i.exerciseWindowMonths);

  switch (i.type) {
    case "death":
    case "incapacity":
      return {
        keepExercisable: unexercised,
        lapseNow: 0,
        lapseIfNotExercised: unexercised,
        returnToPoolNow: 0,
        exerciseBy: addMonths(i.leavingDate, window),
        note: "Rule 12(8): every granted option vests at once. The employee or legal heirs may exercise them.",
      };
    case "retirement":
      return {
        keepExercisable: unexercised,
        lapseNow: 0,
        lapseIfNotExercised: 0,
        returnToPoolNow: 0,
        exerciseBy: null,
        note: "Options keep vesting on the original schedule, as the scheme provides for retirement.",
      };
    case "bad":
      if (i.badLeaverForfeitsVested) {
        return {
          keepExercisable: 0,
          lapseNow: unexercised,
          lapseIfNotExercised: 0,
          returnToPoolNow: unexercised,
          exerciseBy: null,
          note: "Every unexercised option lapses, vested ones included, and returns to the pool.",
        };
      }
    // falls through: the scheme treats bad leavers like good leavers for vested options
    case "good":
    default:
      return {
        keepExercisable: vestedUnexercised,
        lapseNow: unvested,
        lapseIfNotExercised: vestedUnexercised,
        returnToPoolNow: unvested,
        exerciseBy: vestedUnexercised > 0 ? addMonths(i.leavingDate, window) : null,
        note: "Unvested options lapse now and return to the pool. Vested options lapse too if not exercised by the deadline.",
      };
  }
}
