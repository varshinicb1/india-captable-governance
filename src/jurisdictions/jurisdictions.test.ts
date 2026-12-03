import { describe, expect, it } from "vitest";
import { countryList, currencyFor, isCountryCode } from "./countries";
import { fmtInr, fmtInr2, fmtInrCompact, fmtNum } from "@/lib/format";
import { fmtDate as packsFmtDate } from "@/lib/filings/packs";
import { basicPack } from "./basic";
import { companyFormatter, formatterForPack, loadPack, packSummary, registeredPacks, resolvePackCode } from "./registry";
import { ruleAt, ruleProblems } from "./rules";
import { packProblems } from "./validate";
import type { Rule } from "./types";

describe("every registered pack passes the contract", () => {
  for (const s of registeredPacks()) {
    it(`${s.code} (${s.name})`, async () => {
      const p = await loadPack(s.code);
      expect(packProblems(p)).toEqual([]);
      // The sync summary must agree with the pack it loads.
      expect(p.code).toBe(s.code);
      expect(p.country).toBe(s.country);
      expect(p.version).toBe(s.version);
      expect(p.locale).toEqual(s.locale);
      expect(p.features).toEqual(s.features);
    });
  }
});

describe("basic pack", () => {
  it.each(["US", "GB", "CA", "SG", "AE", "DE", "JP", "BR", "KE"])("%s passes the contract", (cc) => {
    expect(packProblems(basicPack(cc))).toEqual([]);
  });

  it("uses the country's currency and has no filings", async () => {
    const p = await loadPack(resolvePackCode({ country: "DE" }));
    expect(p.code).toBe("basic-de");
    expect(p.locale.currency).toBe("EUR");
    expect(p.features.filings).toBe(false);
    expect(p.copy.disclaimer).toContain("Germany");
  });
});

describe("resolvePackCode", () => {
  it("keeps every existing company on India", () => {
    expect(resolvePackCode({})).toBe("in");
    expect(resolvePackCode({ jurisdiction: null, country: null })).toBe("in");
    expect(resolvePackCode({ jurisdiction: "in", country: "IN" })).toBe("in");
    expect(resolvePackCode({ country: "IN" })).toBe("in");
  });
  it("falls back to the basic pack for a country without one", () => {
    expect(resolvePackCode({ country: "FR" })).toBe("basic-fr");
    expect(resolvePackCode({ jurisdiction: "fr-paris", country: "FR" })).toBe("basic-fr");
  });
  it("ignores junk", () => {
    expect(resolvePackCode({ jurisdiction: "../../etc", country: "ZZ" })).toBe("in");
  });
});

describe("India formatting is unchanged", () => {
  const f = formatterForPack("in");
  const values = [0, 1, 9.5, 10, 999, 1000, 99_999, 100_000, 125_000, 1_234_567.89, 9_999_999, 10_000_000, 12_500_000, 2_50_00_00_000, -40_000, -1_25_00_000];
  it.each(values)("%s", (n) => {
    expect(f.money(n)).toBe(fmtInr(n));
    expect(f.money2(n)).toBe(fmtInr2(n));
    expect(f.compact(n)).toBe(fmtInrCompact(n));
    expect(f.number(n)).toBe(fmtNum(n));
  });
  it("dates match the filing packs' format", () => {
    for (const d of ["2026-04-01", "2026-12-03", "2027-03-31"]) expect(f.date(d)).toBe(packsFmtDate(d));
  });
  it("a company row with no country formats as India", () => {
    expect(companyFormatter({}).money(125000)).toBe("₹1,25,000");
  });
});

describe("other countries format in their own currency", () => {
  it("US", () => {
    const f = companyFormatter({ country: "US" });
    expect(f.money(1_250_000)).toBe("$1,250,000");
    expect(f.compact(1_250_000)).toBe("$1.25M");
    expect(f.date("2026-12-03")).toBe("Dec 3, 2026");
  });
  it("UK", () => {
    const f = companyFormatter({ country: "GB" });
    expect(f.money(1_250_000)).toBe("£1,250,000");
    expect(f.date("2026-12-03")).toBe("3 Dec 2026");
  });
  it("Canada", () => {
    const f = companyFormatter({ country: "CA" });
    expect(f.money(1_250_000)).toBe("$1,250,000");
    expect(f.currency).toBe("CAD");
  });
});

describe("countries", () => {
  it("has the big ones and a sane list", () => {
    for (const [cc, cur] of [["IN", "INR"], ["US", "USD"], ["GB", "GBP"], ["CA", "CAD"], ["SG", "SGD"], ["AE", "AED"], ["DE", "EUR"]]) expect(currencyFor(cc!)).toBe(cur);
    const list = countryList();
    expect(list.length).toBeGreaterThan(230);
    expect(list.every((c) => isCountryCode(c.code) && c.name.length > 1)).toBe(true);
  });
});

describe("rules", () => {
  const src = { label: "x", url: "https://example.gov/x" };
  const rules: Rule<number>[] = [
    { value: 100, effectiveFrom: "2018-07-01", effectiveTo: "2022-06-30", source: src },
    { value: 200, effectiveFrom: "2022-07-01", source: src },
  ];
  it("picks the rule in force on a date", () => {
    expect(ruleAt(rules, "2020-01-01")?.value).toBe(100);
    expect(ruleAt(rules, "2022-07-01")?.value).toBe(200);
    expect(ruleAt(rules, "2010-01-01")).toBeUndefined();
    expect(ruleProblems(rules)).toEqual([]);
  });
  it("flags overlaps and missing sources", () => {
    expect(ruleProblems([...rules, { value: 1, effectiveFrom: "2023-01-01", source: { label: "", url: "" } }]).length).toBe(2);
  });
});

describe("summaries", () => {
  it("basic summaries are synchronous and cached", () => {
    expect(packSummary("basic-gb").locale.currency).toBe("GBP");
    expect(packSummary("nonsense").code).toBe("in");
  });
});
