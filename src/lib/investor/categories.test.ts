import { describe, expect, it } from "vitest";
import { buildSharedCapTable, capTableAccess, effectiveMode, holderCategories } from "./categories";

const base = { holderType: "investor", series: "", shares: 0, investedInr: 0, conversionRatio: 1 };

describe("investor categories and rules", () => {
  it("puts holders in categories from what they hold", () => {
    const ins = [
      { holder: "A", kind: "equity" },
      { holder: "a ", kind: "ccd" },
      { holder: "B", kind: "esop_grant" },
    ];
    expect(holderCategories(ins, "A")).toEqual(["equity", "debenture"]);
    expect(holderCategories(ins, "B")).toEqual([]);
  });

  it("uses the most open rule, and drops automatic access when the plan lacks it", () => {
    expect(effectiveMode(["equity", "debenture"], { equity: "off", debenture: "auto" }, true)).toBe("auto");
    expect(effectiveMode(["equity", "debenture"], { equity: "off", debenture: "auto" }, false)).toBe("request");
    expect(effectiveMode(["equity"], { equity: "off" }, true)).toBe("off");
    expect(effectiveMode([], { equity: "auto" }, true)).toBe("off");
    expect(effectiveMode(["preference"], {}, true)).toBe("request");
  });

  it("walks the request states", () => {
    expect(capTableAccess("request", null)).toEqual({ state: "can_request" });
    expect(capTableAccess("request", { status: "pending", requestedAt: "t", decidedAt: null }).state).toBe("pending");
    expect(capTableAccess("request", { status: "approved", requestedAt: "t", decidedAt: "u" })).toEqual({ state: "open", via: "approved" });
    expect(capTableAccess("request", { status: "revoked", requestedAt: "t", decidedAt: "u" }).state).toBe("can_request");
    expect(capTableAccess("off", { status: "approved", requestedAt: "t", decidedAt: "u" }).state).toBe("off");
  });

  it("builds a names-and-holdings table with options pooled and no price paid for shares", () => {
    const t = buildSharedCapTable([
      { ...base, holder: "Founder", holderType: "founder", kind: "equity", shares: 7000, investedInr: 70000 },
      { ...base, holder: "Fund", kind: "ccps", series: "Series A", shares: 1000, conversionRatio: 2, investedInr: 9_000_000 },
      { ...base, holder: "Bond", kind: "ccd", investedInr: 500000 },
      { ...base, holder: "Emp", holderType: "employee", kind: "esop_grant", shares: 1000 },
      { ...base, holder: "Phantom", kind: "phantom", shares: 50 },
    ]);
    expect(t.totalFdShares).toBe(10000);
    expect(t.rows.map((r) => r.holder)).toEqual(["Founder", "Fund", "Bond"]);
    expect(t.rows[0]).toEqual({ holder: "Founder", holding: "Equity", shares: 7000, fdPct: 70, principalInr: null });
    expect(t.rows[1]!.holding).toBe("Series A preference shares");
    expect(t.rows[2]!.principalInr).toBe(500000);
    expect(t.optionPoolPct).toBe(10);
    expect(JSON.stringify(t)).not.toContain("Emp");
  });
});
