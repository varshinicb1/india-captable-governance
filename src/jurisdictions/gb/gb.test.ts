import { describe, expect, it } from "vitest";
import { loadPack, packSummary, resolvePackCode } from "../registry";
import { ruleProblems, valueAt } from "../rules";
import { packProblems } from "../validate";
import pack, { checkCompanyNumber, openReviewItems, partOfUk } from "./index";
import {
  accountsDue,
  accountsLatePenalty,
  asaProblems,
  confirmationStatements,
  ct600Due,
  ct600LatePenalty,
  ctAccountingPeriods,
  ctPaymentDue,
  defaultFirstArd,
  eisLimitsAt,
  emiCompanyCheck,
  emiLimitsAt,
  emiNotificationDue,
  emiValuationExpires,
  ersReturnDue,
  resolutionFilingDue,
  seisEisShareProblems,
  seisLimitsAt,
  sh01Due,
  stampDuty,
  writtenResolutionLapses,
} from "./calc";
import * as R from "./rules-data";

/** Worked examples come from the cited GOV.UK / legislation.gov.uk pages (see sources.ts). */

describe("gb pack contract", () => {
  it("passes packProblems()", () => {
    expect(packProblems(pack)).toEqual([]);
  });

  it("is registered, lazy and resolves for UK companies", async () => {
    expect(packSummary("gb").tier).toBe("beta");
    expect(resolvePackCode({ country: "GB" })).toBe("gb");
    expect(resolvePackCode({ jurisdiction: "gb", country: "GB" })).toBe("gb");
    const loaded = await loadPack("gb");
    expect(loaded.code).toBe("gb");
  });

  it("stays beta, unreviewed, and says it does not file for you", () => {
    expect(pack.tier).toBe("beta");
    expect(pack.reviewer).toBeNull();
    expect(pack.copy.disclaimer).toMatch(/does not file at Companies House or HMRC for you/);
    expect(pack.copy.disclaimer).not.toMatch(/we file/i);
    expect(openReviewItems.length).toBeGreaterThanOrEqual(15);
    expect(openReviewItems.some((r) => r.id === "agent-filing")).toBe(true);
  });

  it("cites https sources for every rule list and register", () => {
    const lists = [R.EMI_NOTICE, R.EMI_LIMITS, R.EMI_LIMITS_NI, R.SEIS_LIMITS, R.EIS_LIMITS, R.EIS_LIMITS_NI, R.VCT_RELIEF_PCT, R.LOCAL_REGISTERS, R.MINIMUM_WAGE, R.COMPANIES_HOUSE_FEES, R.STAMP_DUTY, R.UNFAIR_DISMISSAL_MONTHS];
    for (const l of lists) expect(ruleProblems(l as never[])).toEqual([]);
    for (const r of pack.registers) expect(r.source?.url.startsWith("https://")).toBe(true);
    for (const s of pack.sources) expect(s.url.startsWith("https://")).toBe(true);
  });
});

describe("identifiers and letterhead", () => {
  it("company numbers", () => {
    expect(checkCompanyNumber("").status).toBe("empty");
    expect(checkCompanyNumber("12345678").status).toBe("ok");
    expect(checkCompanyNumber("SC123456").status).toBe("ok");
    expect(checkCompanyNumber("ni123456").status).toBe("ok");
    expect(checkCompanyNumber("1234567").status).toBe("warn");
    expect(checkCompanyNumber("OC123456").status).toBe("warn");
    expect(checkCompanyNumber("ABC").status).toBe("error");
  });

  it("sensitive ids are masked", () => {
    for (const id of ["utr", "paye-ref", "nino", "ch-personal-code"]) expect(pack.identifiers.find((i) => i.id === id)?.sensitive).toBe(true);
  });

  it("trading disclosure line names the part of the UK", () => {
    expect(partOfUk("SC123456")).toBe("Scotland");
    expect(partOfUk("NI123456")).toBe("Northern Ireland");
    expect(partOfUk("01234567")).toBe("England and Wales");
    const lines = pack.letterhead.footerLines({ name: "Acme Ltd", registeredAddress: "1 High Street, London SW1A 1AA", ids: { "company-number": "SC123456" } });
    expect(lines[0]).toBe("Acme Ltd is registered in Scotland. Company number SC123456.");
  });

  it("postcode pattern", () => {
    const re = new RegExp(pack.address.postalCodePattern!);
    for (const ok of ["SW1A 1AA", "M1 1AE", "B33 8TH", "CR2 6XH", "DN55 1PT", "EC1A1BB"]) expect(re.test(ok)).toBe(true);
    for (const bad of ["12345", "SW1A", "ABC 123"]) expect(re.test(bad)).toBe(false);
  });
});

describe("share issues, transfers and resolutions", () => {
  it("SH01 is due one month after allotment", () => {
    expect(sh01Due("2026-03-15")).toBe("2026-04-15");
    expect(sh01Due("2026-01-31")).toBe("2026-02-28");
  });

  it("special resolutions within 15 days; written resolutions lapse after 28 days", () => {
    expect(resolutionFilingDue("2026-05-01")).toBe("2026-05-16");
    expect(writtenResolutionLapses("2026-05-01")).toBe("2026-05-28");
  });

  it("stamp duty: 0.5% over £1,000, rounded up to £5, due in 30 days", () => {
    // HMRC's own example: £1,050 -> £5.25 -> £10.
    expect(stampDuty(1050, "2026-06-01")).toEqual({ duty: 10, certificate: "none", dueBy: "2026-07-01" });
    expect(stampDuty(1000, "2026-06-01")).toMatchObject({ duty: 0, certificate: "certificate-1", dueBy: null });
    expect(stampDuty(800, "2026-06-01", { partOfLargerSeries: true }).duty).toBe(5);
    expect(stampDuty(200_000, "2026-06-01").duty).toBe(1000);
    expect(stampDuty(0, "2026-06-01").duty).toBe(0);
  });
});

describe("EMI", () => {
  it("notification: 92 days before 6 April 2024, then 6 July after the tax year", () => {
    expect(emiNotificationDue("2024-01-10")).toBe("2024-04-11");
    expect(emiNotificationDue("2024-04-06")).toBe("2025-07-06");
    expect(emiNotificationDue("2026-04-05")).toBe("2026-07-06");
    expect(emiNotificationDue("2026-04-06")).toBe("2027-07-06");
    expect(ersReturnDue(2026)).toBe("2027-07-06");
  });

  it("limits switch on 6 April 2026 except for NI goods traders", () => {
    expect(emiLimitsAt("2026-04-05").companyOptionsMax).toBe(3_000_000);
    expect(emiLimitsAt("2026-04-06")).toMatchObject({ grossAssetsMax: 120_000_000, employeesBelow: 500, companyOptionsMax: 6_000_000, exerciseYearsMax: 15 });
    expect(emiLimitsAt("2026-06-01", { niGoodsOrElectricity: true }).grossAssetsMax).toBe(30_000_000);
  });

  it("company check", () => {
    const r = emiCompanyCheck({ grantDate: "2026-06-01", grossAssets: 50_000_000, fullTimeEmployees: 300, unexercisedOptionsValue: 2_000_000, newGrantValue: 500_000 });
    expect(r.ok).toBe(true);
    expect(emiCompanyCheck({ grantDate: "2026-01-01", grossAssets: 50_000_000, fullTimeEmployees: 300, unexercisedOptionsValue: 0, newGrantValue: 0 }).ok).toBe(false);
  });

  it("VAL231 valuation lasts 90 days", () => {
    expect(emiValuationExpires("2026-01-01")).toBe("2026-04-01");
  });

  it("exercise tax: qualifying EMI at market value has no income tax; unapproved taxes the spread", () => {
    const emi = pack.equityPlan.exerciseTax!({ options: 1000, strike: 1, fmv: 5, exerciseDate: "2027-05-01", marginalRatePct: 40, flags: { emi: true, marketValueAtGrant: "1" } });
    expect(emi.taxable).toBe(0);
    const un = pack.equityPlan.exerciseTax!({ options: 1000, strike: 1, fmv: 5, exerciseDate: "2027-05-01", marginalRatePct: 40, flags: { scheme: "unapproved", readilyConvertible: true } });
    expect(un.taxable).toBe(4000);
    expect(un.tax).toBe(1600);
    expect(un.withheldNow).toBe(1600);
  });
});

describe("SEIS / EIS / VCT", () => {
  it("SEIS limits", () => {
    expect(seisLimitsAt("2026-06-01")).toMatchObject({ companyMax: 250_000, grossAssetsMax: 350_000, employeesBelow: 25, investorReliefPct: 50, investorMax: 200_000 });
  });

  it("EIS limits double from 6 April 2026, not for NI goods traders", () => {
    expect(eisLimitsAt("2026-04-05")).toMatchObject({ annualMax: 5_000_000, lifetimeMax: 12_000_000 });
    expect(eisLimitsAt("2026-04-06")).toMatchObject({ annualMax: 10_000_000, annualMaxKic: 20_000_000, lifetimeMax: 24_000_000, lifetimeMaxKic: 40_000_000, grossAssetsBeforeMax: 30_000_000, grossAssetsAfterMax: 35_000_000 });
    expect(eisLimitsAt("2026-06-01", { niGoodsOrElectricity: true }).annualMax).toBe(5_000_000);
    expect(valueAt(R.VCT_RELIEF_PCT, "2026-04-06", 0)).toBe(20);
  });

  it("flags share rights and ASA terms that break SEIS/EIS", () => {
    expect(seisEisShareProblems({ liquidationPreference: true }).length).toBe(1);
    expect(seisEisShareProblems({})).toEqual([]);
    expect(asaProblems({ refundable: false, canVaryCancelOrAssign: false, bearsInterest: false, signedOn: "2026-01-10", longstopDate: "2026-07-10" })).toEqual([]);
    expect(asaProblems({ refundable: true, canVaryCancelOrAssign: false, bearsInterest: true, signedOn: "2026-01-10", longstopDate: "2027-01-10" }).length).toBe(3);
  });
});

describe("accounts, corporation tax and confirmation statement", () => {
  it("accounts: 9 months after the year end, month-end rule", () => {
    expect(accountsDue("2026-03-31")).toBe("2026-12-31");
    expect(accountsDue("2026-06-30")).toBe("2027-03-31");
  });

  it("first accounts: 21 months after incorporation when the first period is over 12 months", () => {
    expect(defaultFirstArd("2026-03-15")).toBe("2027-03-31");
    expect(accountsDue("2027-03-31", { firstPeriod: true, incorporatedOn: "2026-03-15" })).toBe("2027-12-15");
  });

  it("corporation tax: pay 9 months and 1 day, return 12 months", () => {
    expect(ctPaymentDue("2026-03-31")).toBe("2027-01-01");
    expect(ctPaymentDue("2026-06-30")).toBe("2027-04-01");
    expect(ct600Due("2026-03-31")).toBe("2027-03-31");
    expect(ctAccountingPeriods("2026-03-15", "2027-03-31")).toEqual([
      { start: "2026-03-15", end: "2027-03-14" },
      { start: "2027-03-15", end: "2027-03-31" },
    ]);
  });

  it("confirmation statement: 14 days after each 12-month review period", () => {
    expect(confirmationStatements("2026-03-15", 2)).toEqual([
      { reviewEnd: "2027-03-14", due: "2027-03-28" },
      { reviewEnd: "2028-03-14", due: "2028-03-28" },
    ]);
  });

  it("recurring calendar for a company incorporated 15 March 2026", () => {
    const dl = pack.filings.recurring("2026-01-01", "2028-12-31", { entityType: "ltd", indirectTax: false, payroll: false, incorporatedOn: "2026-03-15" });
    const byKey = Object.fromEntries(dl.map((d) => [d.key, d.dueDate]));
    expect(byKey["gb-cs01-2027-03-14"]).toBe("2027-03-28");
    expect(byKey["gb-accounts-2027-03-31"]).toBe("2027-12-15");
    expect(byKey["gb-ct-payment-2027-03-14"]).toBe("2027-12-15");
    expect(byKey["gb-ct600-2027-03-31"]).toBe("2028-03-31");
    expect(dl.every((d) => d.source?.url.startsWith("https://"))).toBe(true);
    expect(dl.some((d) => d.key.startsWith("gb-paye-"))).toBe(false);
  });

  it("payroll adds PAYE on the 22nd, P60 and P11D", () => {
    const dl = pack.filings.recurring("2027-01-01", "2027-12-31", { entityType: "ltd", indirectTax: true, payroll: true });
    expect(dl.filter((d) => d.key.startsWith("gb-paye-")).length).toBe(12);
    expect(dl.find((d) => d.key === "gb-paye-2027-05")?.dueDate).toBe("2027-05-22");
    expect(dl.find((d) => d.key === "gb-p60-2027")?.dueDate).toBe("2027-05-31");
    expect(dl.find((d) => d.key === "gb-accounts-2027-03-31")?.dueDate).toBe("2027-12-31");
  });
});

describe("late filing penalties", () => {
  it("accounts (private company table)", () => {
    expect(accountsLatePenalty("2026-12-31", "2026-12-31")).toBe(0);
    expect(accountsLatePenalty("2026-12-31", "2027-01-20")).toBe(150);
    expect(accountsLatePenalty("2026-12-31", "2027-03-01")).toBe(375);
    expect(accountsLatePenalty("2026-12-31", "2027-05-01")).toBe(750);
    expect(accountsLatePenalty("2026-12-31", "2027-09-01")).toBe(1500);
    expect(accountsLatePenalty("2026-12-31", "2027-01-20", true)).toBe(300);
  });

  it("CT600", () => {
    expect(ct600LatePenalty("2027-03-31", "2027-04-01").fixed).toBe(200);
    expect(ct600LatePenalty("2027-03-31", "2027-08-01").fixed).toBe(400);
    expect(ct600LatePenalty("2027-03-31", "2027-04-01", true).fixed).toBe(1000);
    expect(pack.filings.lateFee!({ form: "CT600", dueDate: "2027-03-31", on: "2027-11-01", nominalCapital: 100 }).certainty).toBe("estimate");
    expect(pack.filings.lateFee!({ form: "SH01", dueDate: "2027-03-31", on: "2027-04-10", nominalCapital: 100 }).certainty).toBe("verify");
  });
});

describe("registers after 18 November 2025", () => {
  it("only the register of members is kept by the company", () => {
    expect(valueAt(R.LOCAL_REGISTERS, "2025-11-17", [])).toContain("psc");
    expect(valueAt(R.LOCAL_REGISTERS, "2025-11-18", [])).toEqual(["members"]);
    expect(pack.registers.find((r) => r.view === "directors")?.label).toMatch(/Companies House holds the official register/);
  });
});
