import { z } from "zod";

/** Checks shared by every form that sends a date, a count or an amount. */

/** Largest whole number the older "ops" tables can hold in one column. */
export const MAX_OPS_NUMBER = 2_000_000_000;

/** A day that exists on the calendar, written like 2026-12-31. */
export function isRealDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1800 || y > 2200) return false;
  const day = new Date(Date.UTC(y, mo - 1, d));
  return day.getUTCMonth() === mo - 1 && day.getUTCDate() === d;
}

export const realDate = (message = "Enter a real date, like 2026-12-31.") => z.string().trim().refine(isRealDate, message);

/** Forms send numbers as numbers or as typed text. Anything else, such as a list or "true", isn't a number. */
const typedNumber = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? Number(v.trim().replaceAll(",", "")) : v);

export const moneyAmount = (label: string, max = 1e13) =>
  z.preprocess(
    typedNumber,
    z
      .number(`${label} must be a number.`)
      .min(0, `${label} can't be less than zero.`)
      .max(max, `${label} is too large.`),
  );

export const wholeCount = (label: string, max = 1e12) =>
  z.preprocess(
    typedNumber,
    z
      .number(`${label} must be a number.`)
      .refine((n) => Number.isInteger(n) || Math.abs(n) > Number.MAX_SAFE_INTEGER, `${label} must be a whole number.`)
      .min(0, `${label} can't be less than zero.`)
      .max(max, `${label} is too large.`),
  );
