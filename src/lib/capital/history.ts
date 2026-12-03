import { signedQuantity } from "@/lib/registers/registers";
import type { CapEvent } from "./capital";

const SHARE_KINDS = new Set(["equity", "ccps"]);
const OPTION_KINDS = new Set(["esop_grant", "phantom"]);

export interface HoldingAsOf {
  holder: string;
  series: string;
  kind: string;
  units: number;
  pct: number;
}

export interface CapTableAsOf {
  date: string;
  totalShares: number;
  holdings: HoldingAsOf[];
  optionsOutstanding: number;
  eventsApplied: number;
}

/**
 * The cap table as it stood at the end of a given day, replayed from the securities ledger.
 * Shares (equity + CCPS) count towards ownership; option grants are shown separately.
 */
export function capTableAsOf(events: CapEvent[], date: string): CapTableAsOf {
  const map = new Map<string, HoldingAsOf>();
  let applied = 0;
  let optionsOutstanding = 0;
  for (const e of events) {
    if (e.eventDate > date) continue;
    applied += 1;
    const q = signedQuantity(e);
    if (OPTION_KINDS.has(e.kind) && e.eventType !== "pool_created") {
      optionsOutstanding += q;
      continue;
    }
    if (!SHARE_KINDS.has(e.kind)) continue;
    const key = `${e.holder.trim().toLowerCase()}|${e.series}`;
    const h = map.get(key) ?? { holder: e.holder, series: e.series, kind: e.kind, units: 0, pct: 0 };
    h.units += q;
    map.set(key, h);
  }
  const holdings = [...map.values()].filter((h) => h.units > 0.0001);
  const totalShares = holdings.reduce((s, h) => s + h.units, 0);
  for (const h of holdings) h.pct = totalShares > 0 ? Math.round((h.units / totalShares) * 10_000) / 100 : 0;
  holdings.sort((a, b) => b.units - a.units);
  return { date, totalShares, holdings, optionsOutstanding: Math.max(0, optionsOutstanding), eventsApplied: applied };
}

/** Dates where the cap table changed, newest first: the "versions" to step through. */
export function capTableVersions(events: CapEvent[]): string[] {
  return [...new Set(events.map((e) => e.eventDate))].sort().reverse();
}
