import type { Rule } from "./types";

/**
 * The rule in force on `date` (ISO), or undefined if none applies. Rules may be given in any order; when two
 * overlap (a pack bug), the one that started later wins.
 */
export function ruleAt<T>(rules: Rule<T>[], date: string): Rule<T> | undefined {
  let best: Rule<T> | undefined;
  for (const r of rules) {
    if (r.effectiveFrom > date) continue;
    if (r.effectiveTo && r.effectiveTo < date) continue;
    if (!best || r.effectiveFrom > best.effectiveFrom) best = r;
  }
  return best;
}

/** Value of the rule in force on `date`, or `fallback`. */
export function valueAt<T>(rules: Rule<T>[], date: string, fallback: T): T {
  return ruleAt(rules, date)?.value ?? fallback;
}

/** Problems with a rule list: gaps are allowed, overlaps and missing sources are not. */
export function ruleProblems<T>(rules: Rule<T>[]): string[] {
  const out: string[] = [];
  const sorted = [...rules].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  sorted.forEach((r, i) => {
    if (!r.source?.url?.startsWith("https://")) out.push(`rule from ${r.effectiveFrom} has no https source`);
    if (r.effectiveTo && r.effectiveTo < r.effectiveFrom) out.push(`rule from ${r.effectiveFrom} ends before it starts`);
    const next = sorted[i + 1];
    if (next && (!r.effectiveTo || r.effectiveTo >= next.effectiveFrom)) out.push(`rules from ${r.effectiveFrom} and ${next.effectiveFrom} overlap`);
  });
  return out;
}
