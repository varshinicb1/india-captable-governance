import { describe, expect, it } from "vitest";
import { packProblems } from "../validate";
import { ruleAt, ruleProblems } from "../rules";
import { loadPack, resolvePackCode } from "../registry";
import pack, { NEEDS_COUNSEL, checkEin, checkItin, checkSsn } from ".";
import {
  assumedParTaxFromCapital,
  assumedParValueCapital,
  authorizedSharesTax,
  delawareFranchiseTax,
  eightyThreeBDeadline,
  formDDeadline,
  isoExerciseWindowEnds,
  isoGrantChecks,
  isoHundredKLimit,
  qsbsExclusionPct,
  rule701NeedsDisclosure,
  valuation409aStatus,
} from "./calc";
import { federalHolidays, irsDue } from "./dates";
import { form1120Due, statesOf, usRecurring } from "./deadlines";
import { BLUE_SKY, BLUE_SKY_ROWS, blueSkyNoticeFee } from "./blue-sky";
import * as R from "./rules";

describe("us-de pack contract", () => {
  it("passes packProblems", () => {
    expect(packProblems(pack)).toEqual([]);
  });

  it("is beta, unreviewed, and keeps the counsel list", () => {
    expect(pack.tier).toBe("beta");
    expect(pack.reviewer).toBeNull();
    expect(pack.templates.set).toBeNull();
    expect(NEEDS_COUNSEL.length).toBeGreaterThan(10);
    expect(pack.copy.disclaimer).toMatch(/not yet reviewed/i);
  });

  it("every source is https and every time rule list is clean", () => {
    expect(pack.sources.every((s) => s.url.startsWith("https://"))).toBe(true);
    for (const [name, rules] of Object.entries(R)) expect([name, ruleProblems(rules as never)]).toEqual([name, []]);
  });

  it("is what a US company resolves to", async () => {
    expect(resolvePackCode({ country: "US" })).toBe("us-de");
    expect((await loadPack("us-de")).code).toBe("us-de");
  });
});

describe("identifiers", () => {
  it("EIN", () => {
    expect(checkEin("12-3456789").status).toBe("ok");
    expect(checkEin("123456789").status).toBe("ok");
    expect(checkEin("07-1234567").status).toBe("warn");
    expect(checkEin("12-345").status).toBe("error");
  });
  it("SSN and ITIN", () => {
    expect(checkSsn("123-45-6789").status).toBe("ok");
    expect(checkSsn("000-12-3456").status).toBe("error");
    expect(checkSsn("912-70-1234").status).toBe("error");
    expect(checkItin("912-70-1234").status).toBe("ok");
    expect(checkItin("912-69-1234").status).toBe("error");
  });
});

describe("Delaware franchise tax (corp.delaware.gov/frtaxcalc worked examples)", () => {
  it("authorized shares method tiers", () => {
    expect(authorizedSharesTax(5_000)).toBe(175);
    expect(authorizedSharesTax(10_000)).toBe(250);
    expect(authorizedSharesTax(10_005)).toBe(335);
    expect(authorizedSharesTax(100_000)).toBe(1_015);
    expect(authorizedSharesTax(10_000_000)).toBe(85_165);
    expect(authorizedSharesTax(1e12)).toBe(200_000);
    expect(authorizedSharesTax(1e12, "2026-12-31", true)).toBe(250_000);
  });

  it("assumed par value capital: Division example $3,311,856 -> $1,600, minimum $400", () => {
    expect(assumedParTaxFromCapital(3_311_856)).toBe(1_600);
    expect(assumedParTaxFromCapital(10)).toBe(400);
  });

  it("typical seed startup pays far less under APVC and the lesser method wins", () => {
    const r = delawareFranchiseTax({ classes: [{ authorized: 10_000_000, parValue: 0.00001 }], issuedShares: 8_000_000, grossAssets: 1_000_000, on: "2026-12-31" });
    expect(assumedParValueCapital([{ authorized: 10_000_000, parValue: 0.00001 }], 8_000_000, 1_000_000)).toBe(1_250_000);
    expect(r.authorizedSharesMethod).toBe(85_165);
    expect(r.assumedParValueMethod).toBe(800);
    expect(r.method).toBe("assumed-par-value-capital");
    expect(r.tax).toBe(800);
    expect(r.totalDue).toBe(850);
    expect(r.certainty).toBe("estimate");
  });

  it("par above assumed par counts at par", () => {
    expect(assumedParValueCapital([{ authorized: 1_000_000, parValue: 1 }], 1_000_000, 100_000)).toBe(1_000_000);
  });

  it("falls back to authorized shares when APVC cannot be computed", () => {
    const r = delawareFranchiseTax({ classes: [{ authorized: 3_000, parValue: null }], issuedShares: 1_000, grossAssets: 5_000, on: "2026-12-31" });
    expect(r.assumedParValueMethod).toBeNull();
    expect(r.tax).toBe(175);
  });
});

describe("deadline arithmetic", () => {
  it("federal holidays include observed days", () => {
    const h = federalHolidays(2027);
    expect(h.has("2027-07-05")).toBe(true); // 4 July 2027 is a Sunday
    expect(h.has("2027-12-24")).toBe(true); // Christmas 2027 is a Saturday
    expect(h.has("2027-11-25")).toBe(true); // Thanksgiving
    expect(federalHolidays(2021).has("2021-12-31")).toBe(true); // 1 Jan 2022 is a Saturday
  });

  it("83(b): 30 days, rolled past weekends and holidays", () => {
    expect(eightyThreeBDeadline("2026-12-10")).toBe("2027-01-11"); // 9 Jan 2027 is a Saturday
    expect(eightyThreeBDeadline("2026-03-01")).toBe("2026-03-31");
    expect(eightyThreeBDeadline("2026-12-02")).toBe("2027-01-04"); // 1 Jan holiday (Fri), then weekend
  });

  it("Form D: 15 days after first sale, rolled past Juneteenth", () => {
    expect(formDDeadline("2026-06-04")).toBe("2026-06-22"); // 19 Jun 2026 is a Friday holiday
    expect(formDDeadline("2026-03-02")).toBe("2026-03-17");
  });

  it("IRS dates roll past DC Emancipation Day", () => {
    expect(irsDue("2028-04-15")).toBe("2028-04-18"); // Sat; Emancipation Day observed Mon 17 Apr
    expect(form1120Due("2026-12-31")).toBe("2027-04-15");
    expect(form1120Due("2025-06-30")).toBe("2025-09-15");
    expect(form1120Due("2027-06-30")).toBe("2027-10-15");
  });
});

describe("recurring calendar", () => {
  const corp = { entityType: "c-corp", indirectTax: false, payroll: true };
  it("lists the core Delaware and IRS deadlines", () => {
    const d = usRecurring("2027-01-01", "2027-12-31", corp);
    const byKey = Object.fromEntries(d.map((x) => [x.key, x.dueDate]));
    expect(byKey["us-de:annual-report:2027"]).toBe("2027-03-01");
    expect(byKey["us:form-1120:2026-12-31"]).toBe("2027-04-15");
    expect(byKey["us:941:2027-Q1"]).toBe("2027-04-30");
    expect(byKey["us:w-2:2027"]).toBe("2027-02-01"); // 31 Jan 2027 is a Sunday
    expect(d.every((x) => x.source?.url.startsWith("https://"))).toBe(true);
  });
  it("LLCs get the 1 June tax, not the corporate report", () => {
    const d = usRecurring("2027-01-01", "2027-12-31", { entityType: "llc", indirectTax: false, payroll: false });
    expect(d.map((x) => x.key)).toContain("us-de:llc-tax:2027");
    expect(d.some((x) => x.key.startsWith("us-de:annual-report"))).toBe(false);
  });
  it("Texas companies get the 15 May report, rolled to Monday", () => {
    const d = usRecurring("2027-01-01", "2027-12-31", { ...corp, region: "TX" });
    expect(d.find((x) => x.key === "us-tx:franchise:2027")?.dueDate).toBe("2027-05-17");
  });
});

describe("409A and ISO rules", () => {
  it("valuation is good for 12 months unless a material event happens", () => {
    expect(valuation409aStatus("2026-01-10", "2027-01-09").status).toBe("ok");
    expect(valuation409aStatus("2026-01-10", "2027-01-10").status).toBe("expired");
    expect(valuation409aStatus("2026-01-10", "2026-06-01", "2026-03-01").status).toBe("stale");
    expect(valuation409aStatus(null, "2026-06-01").status).toBe("missing");
  });

  it("ISO grant checks: price, term, plan approval", () => {
    const base = { grantDate: "2026-02-01", exercisePrice: 1, fmvAtGrant: 1, expiresOn: "2036-01-31", tenPercentHolder: false, planAdoptedOn: "2025-06-01", planApprovedByStockholdersOn: "2025-07-01" };
    expect(isoGrantChecks(base).every((c) => c.ok)).toBe(true);
    const ten = isoGrantChecks({ ...base, tenPercentHolder: true });
    expect(ten[0]!.ok).toBe(false); // needs 110%
    expect(ten[1]!.ok).toBe(false); // needs 5-year term
    expect(isoGrantChecks({ ...base, planApprovedByStockholdersOn: "2026-07-01" })[2]!.ok).toBe(false);
  });

  it("$100,000 limit: earlier grants fill the year first, excess becomes NSO", () => {
    const years = isoHundredKLimit([
      { grantId: "A", grantDate: "2026-01-01", exercisableOn: "2027-01-01", shares: 10_000, fmvAtGrant: 5 },
      { grantId: "B", grantDate: "2026-06-01", exercisableOn: "2027-06-01", shares: 15_000, fmvAtGrant: 5 },
    ]);
    expect(years).toHaveLength(1);
    expect(years[0]!.isoValue).toBe(100_000);
    expect(years[0]!.nsoValue).toBe(25_000);
    expect(years[0]!.tranches.find((t) => t.grantId === "B")).toMatchObject({ isoShares: 10_000, nsoShares: 5_000 });
  });

  it("post-termination window", () => {
    expect(isoExerciseWindowEnds("2026-11-30")).toBe("2027-02-28");
    expect(isoExerciseWindowEnds("2026-11-30", true)).toBe("2027-11-30");
  });

  it("exercise tax: NSO taxed now, ISO deferred with AMT note", () => {
    const nso = pack.equityPlan.exerciseTax!({ options: 1_000, strike: 1, fmv: 5, exerciseDate: "2026-12-01", marginalRatePct: 24, flags: { iso: false } });
    expect(nso.taxable).toBe(4_000);
    expect(nso.tax).toBe(960);
    expect(nso.netCashToExercise).toBe(1_960);
    const iso = pack.equityPlan.exerciseTax!({ options: 1_000, strike: 1, fmv: 5, exerciseDate: "2026-12-01", marginalRatePct: 24, flags: { iso: true }, leavingDate: "2026-08-01" });
    expect(iso.deferred).toBe(true);
    expect(iso.tax).toBe(0);
    expect(iso.notes.join(" ")).toMatch(/alternative minimum tax/);
    expect(iso.checks.find((c) => c.label.includes("post-termination"))?.ok).toBe(false);
  });
});

describe("QSBS and Rule 701", () => {
  it("old rule: more than 5 years for 100%", () => {
    expect(qsbsExclusionPct("2020-01-01", "2025-01-01").pct).toBe(0);
    expect(qsbsExclusionPct("2020-01-01", "2025-01-02").pct).toBe(100);
  });
  it("post-OBBBA tiers for stock acquired after 4 July 2025", () => {
    expect(qsbsExclusionPct("2025-08-01", "2028-07-31").pct).toBe(0);
    expect(qsbsExclusionPct("2025-08-01", "2028-08-01").pct).toBe(50);
    expect(qsbsExclusionPct("2025-08-01", "2029-08-01").pct).toBe(75);
    expect(qsbsExclusionPct("2025-08-01", "2030-08-01").pct).toBe(100);
    expect(ruleAt(R.QSBS, "2025-07-05")?.value.perIssuerCap).toBe(15_000_000);
  });
  it("Rule 701(e) disclosure above $10M", () => {
    expect(rule701NeedsDisclosure(10_000_000, "2026-06-01")).toBe(false);
    expect(rule701NeedsDisclosure(10_000_001, "2026-06-01")).toBe(true);
  });
});

describe("late fees", () => {
  it("Delaware: $200 plus interest", () => {
    const r = pack.filings.lateFee!({ form: "Delaware annual franchise tax report", dueDate: "2027-03-01", on: "2027-04-15", nominalCapital: 0, amount: 1_000 });
    expect(r.amount).toBe(200 + 30);
    expect(r.certainty).toBe("estimate");
  });
  it("Form 5472: $25,000; Form D: verify", () => {
    expect(pack.filings.lateFee!({ form: "Form 5472", dueDate: "2027-04-15", on: "2027-05-01", nominalCapital: 0 }).amount).toBe(25_000);
    expect(pack.filings.lateFee!({ form: "Form D", dueDate: "2027-04-15", on: "2027-05-01", nominalCapital: 0 }).certainty).toBe("verify");
  });
});

describe("state calendars", () => {
  const base = { entityType: "c-corp", indirectTax: false, payroll: false, incorporatedOn: "2024-05-20" };
  const keys = (region: string, from = "2027-01-01", to = "2027-12-31") =>
    Object.fromEntries(usRecurring(from, to, { ...base, region }).map((d) => [d.key, d.dueDate]));

  it("reads several states from the region", () => {
    expect(statesOf("ca, ny ,TX")).toEqual(["CA", "NY", "TX"]);
    expect(statesOf("DE")).toEqual([]);
  });
  it("California: Form 100 and the Statement of Information", () => {
    const k = keys("CA");
    expect(k["us-ca:form-100:2026-12-31"]).toBe("2027-04-15");
    expect(k["us-ca:statement-of-information:2027"]).toBe("2027-05-31");
  });
  it("New York: biennial statement every two years in the incorporation month", () => {
    expect(keys("NY")["us-ny:biennial:2027"]).toBeUndefined();
    expect(keys("NY", "2026-01-01", "2026-12-31")["us-ny:biennial:2026"]).toBe("2026-05-31");
  });
  it("Wyoming and Nevada: anniversary-month filings", () => {
    expect(keys("WY")["us-wy:annual-report:2027"]).toBe("2027-05-01");
    expect(keys("NV")["us-nv:annual-list:2027"]).toBe("2027-05-31");
  });
  it("leaves anniversary filings out when the incorporation date is unknown", () => {
    const d = usRecurring("2027-01-01", "2027-12-31", { entityType: "c-corp", indirectTax: false, payroll: false, region: "NY,WY,NV" });
    expect(d.some((x) => /us-(ny|wy|nv):/.test(x.key))).toBe(false);
  });
  it("passes the contract with a multi-state profile", () => {
    const d = usRecurring("2026-01-01", "2027-12-31", { ...base, region: "CA,NY,TX,WY,NV", payroll: true });
    expect(new Set(d.map((x) => x.key)).size).toBe(d.length);
    expect(d.every((x) => x.source?.url.startsWith("https://"))).toBe(true);
  });
});

describe("state notice (blue sky) fees, NASAA schedule of 1 Oct 2026", () => {
  const amt = { stateOffering: 200_000, totalOffering: 1_000_000 };
  it("covers 50 states, DC, PR and VI", () => {
    expect(Object.keys(BLUE_SKY_ROWS)).toHaveLength(53);
    expect(ruleProblems(BLUE_SKY)).toEqual([]);
  });
  it("fixed fees", () => {
    expect(blueSkyNoticeFee("CA", amt)).toMatchObject({ amount: 300, required: true, certainty: "estimate", efdSystemFee: 160 });
    expect(blueSkyNoticeFee("ny", { stateOffering: 0, totalOffering: 400_000 }).amount).toBe(300);
  });
  it("formula fees", () => {
    expect(blueSkyNoticeFee("AR", amt).amount).toBe(200);
    expect(blueSkyNoticeFee("DE", { stateOffering: 10_000, totalOffering: 1 }).amount).toBe(200);
    expect(blueSkyNoticeFee("DE", { stateOffering: 1_000_000, totalOffering: 1 }).amount).toBe(1_000);
    expect(blueSkyNoticeFee("MA", { stateOffering: 0, totalOffering: 3_000_000 }).amount).toBe(500);
    expect(blueSkyNoticeFee("NY", amt).amount).toBe(1_200);
    expect(blueSkyNoticeFee("TX", amt).amount).toBe(500);
    expect(blueSkyNoticeFee("TX", { stateOffering: 0, totalOffering: 200_000 }).amount).toBe(200);
    expect(blueSkyNoticeFee("MN", amt).amount).toBe(300);
    expect(blueSkyNoticeFee("UT", { stateOffering: 0, totalOffering: 500_000 }).amount).toBe(0);
  });
  it("no filing in Florida; uncertain rows say verify", () => {
    expect(blueSkyNoticeFee("FL", amt)).toMatchObject({ required: false, amount: 0 });
    expect(blueSkyNoticeFee("MT", amt)).toMatchObject({ amount: null, certainty: "verify" });
    expect(blueSkyNoticeFee("ZZ", amt).certainty).toBe("verify");
  });
});
