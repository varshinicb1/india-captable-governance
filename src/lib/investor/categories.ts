/**
 * Investor user type: pure rules (no I/O) so they can be unit-tested and reused.
 *
 * "Investor" covers shareholders and debenture holders. A company decides, per category of holder,
 * whether they see the cap table automatically, must ask first, or don't see it at all.
 */

export const INVESTOR_CATEGORIES = ["equity", "preference", "debenture", "convertible"] as const;
export type InvestorCategory = (typeof INVESTOR_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<InvestorCategory, string> = {
  equity: "Equity shareholders",
  preference: "Preference shareholders",
  debenture: "Debenture holders",
  convertible: "iSAFE and warrant holders",
};

export const ACCESS_MODES = ["auto", "request", "off"] as const;
export type AccessMode = (typeof ACCESS_MODES)[number];

export const MODE_LABELS: Record<AccessMode, string> = {
  auto: "See it automatically",
  request: "Ask first",
  off: "Don't share",
};

/** Default for every category until the company changes it. */
export const DEFAULT_MODE: AccessMode = "request";

export function isInvestorCategory(v: unknown): v is InvestorCategory {
  return typeof v === "string" && (INVESTOR_CATEGORIES as readonly string[]).includes(v);
}

export function isAccessMode(v: unknown): v is AccessMode {
  return typeof v === "string" && (ACCESS_MODES as readonly string[]).includes(v);
}

/** Which investor category an instrument kind puts its holder in (null: not an investor holding). */
export function categoryOfKind(kind: string): InvestorCategory | null {
  switch (kind) {
    case "equity":
      return "equity";
    case "ccps":
      return "preference";
    case "ccd":
      return "debenture";
    case "isafe":
    case "warrant":
      return "convertible";
    default:
      return null; // options, phantom units, SARs, revenue share: employee or contractual, not an investor holding
  }
}

export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Categories one holder falls in, from their instruments. */
export function holderCategories(instruments: Array<{ holder: string; kind: string }>, holder: string): InvestorCategory[] {
  const out = new Set<InvestorCategory>();
  for (const i of instruments) {
    if (!sameName(i.holder, holder)) continue;
    const c = categoryOfKind(i.kind);
    if (c) out.add(c);
  }
  return INVESTOR_CATEGORIES.filter((c) => out.has(c));
}

const RANK: Record<AccessMode, number> = { off: 0, request: 1, auto: 2 };

/**
 * The rule that applies to a holder in several categories: the most open one. Automatic access only
 * counts while the company's plan includes it; otherwise it falls back to "ask first".
 */
export function effectiveMode(
  categories: InvestorCategory[],
  rules: Partial<Record<InvestorCategory, AccessMode>>,
  autoAllowed: boolean,
): AccessMode {
  if (categories.length === 0) return "off";
  let best: AccessMode = "off";
  for (const c of categories) {
    let m = rules[c] ?? DEFAULT_MODE;
    if (m === "auto" && !autoAllowed) m = "request";
    if (RANK[m] > RANK[best]) best = m;
  }
  return best;
}

export type RequestStatus = "pending" | "approved" | "denied" | "revoked";

export type CapTableAccess =
  | { state: "open"; via: "auto" | "approved" }
  | { state: "can_request" }
  | { state: "pending"; requestedAt: string }
  | { state: "denied"; decidedAt: string | null }
  | { state: "off" };

/** Whether the investor may open the cap table now, and if not, what they can do. */
export function capTableAccess(mode: AccessMode, latest: { status: RequestStatus; requestedAt: string; decidedAt: string | null } | null): CapTableAccess {
  if (mode === "off") return { state: "off" };
  if (mode === "auto") return { state: "open", via: "auto" };
  if (!latest || latest.status === "revoked") return { state: "can_request" };
  if (latest.status === "approved") return { state: "open", via: "approved" };
  if (latest.status === "pending") return { state: "pending", requestedAt: latest.requestedAt };
  return { state: "denied", decidedAt: latest.decidedAt };
}

/** One row of the cap table as an investor (or a share-link viewer) sees it: names and holdings only. */
export interface SharedCapRow {
  holder: string;
  /** "Equity", "Series A CCPS", "Debentures"... */
  holding: string;
  /** Shares on an as-converted basis (0 for unconverted notes). */
  shares: number;
  /** Percent of fully diluted shares. */
  fdPct: number;
  /** Debentures and iSAFEs are held as an amount until they convert. */
  principalInr: number | null;
}

export interface SharedCapTable {
  rows: SharedCapRow[];
  totalFdShares: number;
  /** Options, granted and not yet granted, shown as one line so employees' grants stay private. */
  optionPoolShares: number;
  optionPoolPct: number;
}

type CapInput = {
  holder: string;
  holderType: string;
  kind: string;
  series: string;
  shares: number;
  investedInr: number;
  conversionRatio: number;
};

function holdingLabel(kind: string, series: string): string {
  const s = series.trim();
  const has = (re: RegExp) => re.test(s);
  switch (kind) {
    case "equity":
      return s && !/^equity$/i.test(s) ? `Equity (${s})` : "Equity";
    case "ccps":
      return s ? (has(/preference|ccps/i) ? s : `${s} preference shares`) : "Preference shares";
    case "ccd":
      return s ? (has(/debenture|ccd/i) ? s : `${s} debentures`) : "Debentures";
    case "isafe":
      return s ? (has(/safe/i) ? s : `${s} iSAFE`) : "iSAFE";
    case "warrant":
      return s ? (has(/warrant/i) ? s : `${s} warrants`) : "Warrants";
    default:
      return s || kind;
  }
}

/**
 * Builds the shared view of a cap table. It takes only names and holdings from the instruments, so no
 * PAN, address, email, folio, price paid or employee grant can reach the viewer from here.
 */
export function buildSharedCapTable(instruments: CapInput[]): SharedCapTable {
  let optionPool = 0;
  let totalFd = 0;
  const acc = new Map<string, SharedCapRow>();
  for (const i of instruments) {
    const shares = Math.max(0, Number(i.shares) || 0);
    if (i.kind === "esop_pool" || i.kind === "esop_grant") {
      optionPool += shares;
      totalFd += shares;
      continue;
    }
    const cat = categoryOfKind(i.kind);
    if (!cat) continue; // phantom units, SARs and revenue share are not ownership
    const asConverted = i.kind === "ccps" ? shares * (Number(i.conversionRatio) || 1) : i.kind === "equity" || i.kind === "warrant" ? shares : 0;
    totalFd += asConverted;
    const label = holdingLabel(i.kind, i.series);
    const key = `${i.holder.trim().toLowerCase()}|${label}`;
    const row = acc.get(key) ?? { holder: i.holder.trim(), holding: label, shares: 0, fdPct: 0, principalInr: null };
    row.shares += asConverted;
    if (i.kind === "ccd" || i.kind === "isafe") row.principalInr = (row.principalInr ?? 0) + Math.max(0, Number(i.investedInr) || 0);
    acc.set(key, row);
  }
  const rows = [...acc.values()].map((r) => ({ ...r, fdPct: totalFd > 0 ? (r.shares / totalFd) * 100 : 0 }));
  rows.sort((a, b) => b.shares - a.shares || (b.principalInr ?? 0) - (a.principalInr ?? 0) || a.holder.localeCompare(b.holder));
  return {
    rows,
    totalFdShares: totalFd,
    optionPoolShares: optionPool,
    optionPoolPct: totalFd > 0 ? (optionPool / totalFd) * 100 : 0,
  };
}
