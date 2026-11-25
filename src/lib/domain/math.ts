/** Round half away from zero to `dp` decimals. Explicit, deterministic. */
export function roundTo(value: number, dp: number): number {
  if (!Number.isFinite(value)) throw new RangeError("Non-finite value");
  const f = 10 ** dp;
  const scaled = Math.abs(value) * f;
  // Scale epsilon proportionally to magnitude to compensate for IEEE-754 decimal representation noise (e.g., 12.34565 * 1e4).
  const r = Math.round(scaled + scaled * Number.EPSILON * 16) / f;
  return value < 0 ? -r : r;
}

/** Money is rounded to paise (2dp). */
export const money = (v: number) => roundTo(v, 2);
/** Price per share is rounded to 4dp; documented assumption. */
export const price = (v: number) => roundTo(v, 4);
/** Newly issued shares are rounded DOWN to whole shares (no fractional shares). */
export const wholeSharesDown = (v: number) => Math.floor(v + 1e-9);

export function assertNonNeg(name: string, v: number) {
  if (!Number.isFinite(v) || v < 0) throw new RangeError(`${name} must be a non-negative number`);
}
