import type { CapitalEntry } from "./capital";
import { addDays, daysBetween, VALUATION_ESOP_WINDOW_DAYS, VALUATION_ISSUE_WINDOW_DAYS } from "./capital";

/**
 * Valuation expiry alerts. A share issue or ESOP exercise priced on a stale valuation is a common and costly
 * mistake, so each use gets its own clock:
 *   - fema: issue or transfer involving a non-resident needs a fair-value certificate at most 90 days old.
 *   - share_issue: a fresh allotment for cash; we apply the same 90 days (FEMA when any money is foreign,
 *     and good practice otherwise).
 *   - esop: perquisite FMV for ESOP exercises, merchant banker report at most 180 days old (Rule 15(6)(d)).
 * A report marked "other" counts for nothing. The newest report for each use wins; a "share_issue" report also
 * serves FEMA, and any merchant-banker report also serves ESOPs.
 *
 * Pure function, safe to import from any group (G2 folds it into the compliance health score).
 */
export type ValuationUse = "share_issue" | "fema" | "esop";

export interface ValuationAlert {
  kind: ValuationUse;
  label: string;
  reportDate: string | null;
  expiresOn: string | null;
  daysLeft: number | null;
  status: "ok" | "expiring" | "expired" | "missing";
  message: string;
}

const WINDOW: Record<ValuationUse, number> = {
  share_issue: VALUATION_ISSUE_WINDOW_DAYS,
  fema: VALUATION_ISSUE_WINDOW_DAYS,
  esop: VALUATION_ESOP_WINDOW_DAYS,
};

const SHORT: Record<ValuationUse, string> = {
  share_issue: "a share issue",
  fema: "a foreign investment",
  esop: "ESOP exercises",
};

const LABEL: Record<ValuationUse, string> = {
  share_issue: "Share issue",
  fema: "Foreign investment (FEMA)",
  esop: "ESOP exercise (perquisite FMV)",
};

/** Days before expiry when an alert turns amber. */
export const EXPIRING_SOON_DAYS = 30;

export function valuationAlerts(entries: CapitalEntry[], today: string): ValuationAlert[] {
  const vals = entries
    .filter((e): e is Extract<CapitalEntry, { kind: "valuation" }> => e.kind === "valuation")
    .sort((a, b) => b.entryDate.localeCompare(a.entryDate));
  const serves = (use: ValuationUse, v: (typeof vals)[number]) => {
    const p = v.data.purpose;
    if (use === "esop") return p === "esop" || v.data.valuerType === "merchant_banker";
    if (use === "fema") return p === "fema" || p === "share_issue";
    return p === "share_issue" || p === "fema";
  };
  return (["share_issue", "fema", "esop"] as const).map((kind) => {
    const v = vals.find((x) => x.entryDate <= today && serves(kind, x)) ?? null;
    if (!v) {
      return { kind, label: LABEL[kind], reportDate: null, expiresOn: null, daysLeft: null, status: "missing", message: `No valuation report on file for ${SHORT[kind]}.` };
    }
    const expiresOn = addDays(v.entryDate, WINDOW[kind]);
    const daysLeft = daysBetween(today, expiresOn);
    const status: ValuationAlert["status"] = daysLeft < 0 ? "expired" : daysLeft <= EXPIRING_SOON_DAYS ? "expiring" : "ok";
    const message =
      status === "expired"
        ? `The ${v.entryDate} report expired on ${expiresOn} for ${SHORT[kind]}. Get a fresh one before the next allotment.`
        : status === "expiring"
          ? `The ${v.entryDate} report can be used for ${SHORT[kind]} for ${daysLeft} more day${daysLeft === 1 ? "" : "s"} (until ${expiresOn}).`
          : `Valid for ${SHORT[kind]} until ${expiresOn}.`;
    return { kind, label: LABEL[kind], reportDate: v.entryDate, expiresOn, daysLeft, status, message };
  });
}
