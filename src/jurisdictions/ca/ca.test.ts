import { describe, expect, it } from "vitest";
import { loadPack, resolvePackCode } from "../registry";
import { packProblems } from "../validate";
import { ruleProblems, valueAt } from "../rules";
import pack from "./index";
import { form45106F1Fee, ontario45106F1LateFee, annualMeetingDue, annualReturnDue, directorChangeDue, form45106F1Due, iscFilingDue, iscRegisterUpdateDue, t2BalanceDue, t2FilingDue, t4Due } from "./deadlines";
import { CAPITAL_GAINS_INCLUSION_RATE, LCGE_QSBC, NON_CCPC_VESTING_LIMIT, OPTION_DEDUCTION_RATE, exerciseTax, nonQualifiedEmployeeNoticeDue, vestingLimitExcess } from "./tax";
import { checkBn, checkGstHst, checkSin, luhnOk, POSTAL_CODE_PATTERN } from "./ids";
import { PROVINCES } from "./provinces";
import { REVIEW_ITEMS } from "./review";

describe("Canada pack contract", () => {
  it("passes packProblems", () => {
    expect(packProblems(pack)).toEqual([]);
  });
  it("is beta, unreviewed, and loads lazily from the registry", async () => {
    expect(pack.tier).toBe("beta");
    expect(pack.reviewer).toBeNull();
    expect(resolvePackCode({ country: "CA" })).toBe("ca");
    expect((await loadPack("ca")).code).toBe("ca");
  });
  it("cites https primary sources everywhere", () => {
    const urls = [
      ...pack.sources.map((s) => s.url),
      ...pack.filings.eventForms.map((f) => f.source!.url),
      ...pack.registers.flatMap((r) => (r.source ? [r.source.url] : [])),
      ...pack.equityPlan.sources.map((s) => s.url),
      ...PROVINCES.flatMap((p) => [p.statute.url, p.directorResidency.source.url, p.annualFiling.source.url, p.beneficialOwnership.source.url]),
    ];
    for (const u of urls) expect(u).toMatch(/^https:\/\//);
  });
  it("time-dependent tax rules have sources and no overlaps", () => {
    for (const r of [OPTION_DEDUCTION_RATE, NON_CCPC_VESTING_LIMIT, CAPITAL_GAINS_INCLUSION_RATE, LCGE_QSBC]) expect(ruleProblems(r)).toEqual([]);
  });
  it("keeps open legal/CPA items flagged and says so in copy", () => {
    expect(REVIEW_ITEMS.filter((i) => i.status === "open").map((i) => i.id).sort()).toEqual(["45-106f1-fees", "esign-certificates", "our-sales-tax", "provincial-annual-returns", "quebec-law-25-pia"]);
    expect(REVIEW_ITEMS.find((i) => i.id === "canada-growth-incentive")?.status).toBe("watch");
    expect(new Set(REVIEW_ITEMS.map((i) => i.id)).size).toBe(REVIEW_ITEMS.length);
    expect(pack.copy.disclaimer).toMatch(/not yet reviewed/);
    expect(PROVINCES.find((p) => p.code === "AB")?.annualFiling.certainty).toBe("verify");
    expect(PROVINCES.find((p) => p.code === "ON")?.annualFiling.rule).toMatch(/T2 return/);
  });
  it("has no legal templates yet and no checkout", () => {
    expect(pack.templates.set).toBeNull();
    expect(pack.payments.provider).toBe("none");
  });
});

describe("event deadlines", () => {
  it("Form 45-106F1: 10 days after the distribution", () => {
    expect(form45106F1Due("2026-03-25")).toBe("2026-04-04");
    expect(pack.filings.eventForms.find((f) => f.form === "Form 45-106F1")?.dueWithinDays).toBe(10);
  });
  it("ISC: register within 15 days of learning; filing within 15 days of the change", () => {
    expect(iscRegisterUpdateDue("2026-12-20")).toBe("2027-01-04");
    expect(iscFilingDue("2027-01-04")).toBe("2027-01-19");
  });
  it("Form 45-106F1 fees and Ontario late fee", () => {
    expect(form45106F1Fee("ON", 5_000_000)).toBe(350);
    expect(form45106F1Fee("BC", 100_000)).toBe(200);
    expect(form45106F1Fee("BC", 2_000_000)).toBe(600);
    expect(form45106F1Fee("AB", 1_000_000)).toBeNull();
    expect(ontario45106F1LateFee(7)).toBe(700);
    expect(ontario45106F1LateFee(90)).toBe(5000);
    const r = pack.filings.lateFee!({ form: "Form 45-106F1", dueDate: "2026-04-04", on: "2026-04-11", nominalCapital: 0 });
    expect(r).toMatchObject({ daysLate: 7, amount: 700, certainty: "estimate" });
    expect(pack.filings.lateFee!({ form: "T2", dueDate: "2027-06-30", on: "2027-07-10", nominalCapital: 0 }).amount).toBeNull();
  });
  it("non-qualified option notice to the employee within 30 days", () => {
    expect(nonQualifiedEmployeeNoticeDue("2026-12-15")).toBe("2027-01-14");
  });
  it("directors change: 15 days", () => {
    expect(directorChangeDue("2026-02-20")).toBe("2026-03-07");
  });
});

const byId = (list: { key: string; dueDate: string }[], id: string) => list.find((d) => d.key === id);

describe("recurring deadlines", () => {
  it("T2 return six months after year end; month ends stay month ends", () => {
    expect(t2FilingDue("2026-12-31")).toBe("2027-06-30");
    expect(t2FilingDue("2026-09-30")).toBe("2027-03-31");
    expect(t2FilingDue("2026-03-15")).toBe("2026-09-15");
  });
  it("T2 balance due: two months, three for an eligible small-business CCPC", () => {
    expect(t2BalanceDue("2026-12-31", { eligibleSmallBusinessCcpc: false })).toBe("2027-02-28");
    expect(t2BalanceDue("2026-12-31", { eligibleSmallBusinessCcpc: true })).toBe("2027-03-31");
  });
  it("T4: last day of February, leap years included", () => {
    expect(t4Due(2026)).toBe("2027-02-28");
    expect(t4Due(2027)).toBe("2028-02-29");
  });
  it("CBCA annual return: 60 days after the anniversary", () => {
    expect(annualReturnDue("2024-03-10", 2026)).toBe("2026-05-09");
    expect(annualReturnDue("2024-02-29", 2027)).toBe("2027-04-29");
  });
  it("annual meeting: earlier of six months after year end and 15 months after the last meeting", () => {
    expect(annualMeetingDue("2026-12-31")).toBe("2027-06-30");
    expect(annualMeetingDue("2026-12-31", "2026-01-15")).toBe("2027-04-15");
  });
  it("lists the calendar for a payroll company in Quebec, inside the window, with stable keys", () => {
    const dl = pack.filings.recurring("2027-01-01", "2027-12-31", { entityType: "cbca-corporation", indirectTax: true, payroll: true, region: "QC", incorporatedOn: "2025-05-01" });
    const keys = dl.map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(dl.every((d) => d.dueDate >= "2027-01-01" && d.dueDate <= "2027-12-31")).toBe(true);
    expect(byId(dl, "ca-t2-2026-12-31")?.dueDate).toBe("2027-06-30");
    expect(byId(dl, "ca-t4-2026")?.dueDate).toBe("2027-02-28");
    expect(byId(dl, "ca-annual-return-2027")?.dueDate).toBe("2027-06-30");
    expect(byId(dl, "ca-qc-req-updating-2027")?.dueDate).toBe("2027-11-15");
    expect(dl.filter((d) => d.key.startsWith("ca-source-deductions-")).length).toBe(12);
    expect(dl.every((d) => d.source?.url.startsWith("https://"))).toBe(true);
  });
  it("leaves out payroll, Quebec and annual return items when they don't apply", () => {
    const dl = pack.filings.recurring("2027-01-01", "2027-12-31", { entityType: "cbca-corporation", indirectTax: false, payroll: false });
    expect(dl.some((d) => d.key.startsWith("ca-t4-") || d.key.startsWith("ca-qc-") || d.key.startsWith("ca-annual-return-"))).toBe(false);
  });
  it("uses the company's own fiscal year", () => {
    const dl = pack.filings.recurring("2027-01-01", "2027-12-31", { entityType: "cbca-corporation", indirectTax: false, payroll: false, fiscalYearStart: { month: 4, day: 1 } });
    expect(byId(dl, "ca-t2-2027-03-31")?.dueDate).toBe("2027-09-30");
  });
});

describe("stock option benefit", () => {
  const base = { options: 1000, strike: 1, fmv: 11, exerciseDate: "2026-06-01", marginalRatePct: 40 };

  it("non-CCPC, priced at FMV at grant: 50% deduction, taxed and withheld at exercise", () => {
    const r = exerciseTax({ ...base, flags: { ccpc: false, strikeAtLeastFmvAtGrant: true } });
    expect(r.taxable).toBe(5000);
    expect(r.tax).toBe(2000);
    expect(r.withheldNow).toBe(2000);
    expect(r.deferred).toBe(false);
    expect(r.taxDueBy).toBe("2027-04-30");
  });
  it("non-CCPC over the $200,000 vesting limit: no deduction", () => {
    const r = exerciseTax({ ...base, flags: { ccpc: false, strikeAtLeastFmvAtGrant: true, withinVestingLimit: false } });
    expect(r.taxable).toBe(10000);
  });
  it("never assumes the deduction when grant pricing is unconfirmed", () => {
    const r = exerciseTax({ ...base });
    expect(r.taxable).toBe(10000);
    expect(r.notes.join(" ")).toMatch(/No 50% deduction assumed/);
  });
  it("CCPC: deferred to the year of sale; two-year hold gives the deduction even if under-priced", () => {
    const held = exerciseTax({ ...base, saleDate: "2028-06-01", flags: { ccpc: true } });
    expect(held.deferred).toBe(true);
    expect(held.withheldNow).toBe(0);
    expect(held.taxable).toBe(5000);
    expect(held.taxDueBy).toBe("2029-04-30");
    const early = exerciseTax({ ...base, saleDate: "2027-01-10", flags: { ccpc: true } });
    expect(early.taxable).toBe(10000);
    const unsold = exerciseTax({ ...base, flags: { ccpc: true } });
    expect(unsold.taxDueBy).toBeNull();
  });
  it("underwater exercise has no benefit", () => {
    expect(exerciseTax({ ...base, fmv: 0.5 }).taxable).toBe(0);
  });
  it("rates by date", () => {
    expect(valueAt(OPTION_DEDUCTION_RATE, "2026-06-01", 0)).toBe(0.5);
    expect(valueAt(CAPITAL_GAINS_INCLUSION_RATE, "2026-06-01", 0)).toBe(0.5);
    expect(valueAt(LCGE_QSBC, "2025-06-01", 0)).toBe(1_250_000);
    expect(valueAt(LCGE_QSBC, "2026-06-01", 0)).toBe(1_275_000);
    expect(valueAt(LCGE_QSBC, "2027-06-01", 0)).toBe(1_308_150);
    expect(valueAt(LCGE_QSBC, "2028-06-01", -1)).toBe(-1);
    expect(valueAt(LCGE_QSBC, "2024-01-01", -1)).toBe(-1);
    expect(valueAt(NON_CCPC_VESTING_LIMIT, "2021-06-30", -1)).toBe(-1);
  });
  it("vesting limit excess", () => {
    expect(vestingLimitExcess([{ options: 30000, fmvAtGrant: 10 }], "2026-01-01")).toBe(100000);
    expect(vestingLimitExcess([{ options: 10000, fmvAtGrant: 10 }], "2026-01-01")).toBe(0);
  });
});

describe("identifiers and formats", () => {
  it("BN and GST/HST", () => {
    expect(checkBn("123456782").status).toBe("ok");
    expect(checkBn("123456789").status).toBe("warn");
    expect(checkBn("12345").status).toBe("error");
    expect(checkGstHst("123456782 RT0001").status).toBe("ok");
    expect(checkGstHst("123456782 RP0001").status).toBe("error");
  });
  it("SIN uses the Luhn check", () => {
    expect(luhnOk("130692544")).toBe(true);
    expect(checkSin("130 692 544").status).toBe("ok");
    expect(checkSin("130 692 545").status).toBe("error");
    expect(pack.identifiers.find((i) => i.id === "sin")?.sensitive).toBe(true);
  });
  it("postal codes", () => {
    const re = new RegExp(POSTAL_CODE_PATTERN);
    expect(re.test("K1A 0B1")).toBe(true);
    expect(re.test("M5V3L9")).toBe(true);
    expect(re.test("W1A 0B1")).toBe(false);
    expect(re.test("D1A 0B1")).toBe(false);
  });
  it("formats CAD in en-CA", () => {
    expect(new Intl.NumberFormat(pack.locale.numberLocale, { style: "currency", currency: "CAD" }).format(1234.5)).toBe("$1,234.50");
  });
});
