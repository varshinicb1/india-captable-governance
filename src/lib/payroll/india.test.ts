import { describe, expect, it } from "vitest";
import {
  addWorkingDays,
  buildPayslip,
  buildSalaryStructure,
  deductionsNote,
  fullAndFinal,
  gratuity,
  incomeTax,
  isFiftyPercentHraCity,
  professionalTaxMonthly,
  salaryAnnexureText,
  serviceBetween,
} from "./india";
import { PF } from "./india-rules";

describe("income tax, tax year 2026-27", () => {
  it("new regime: no tax up to ₹12 lakh (rebate)", () => {
    expect(incomeTax(12_00_000, "new").total).toBe(0);
  });
  it("new regime: marginal relief just above ₹12 lakh", () => {
    // Slab tax 61,500, but tax may not exceed the ₹10,000 above the limit; plus 4% cess.
    expect(incomeTax(12_10_000, "new").total).toBe(10_400);
  });
  it("new regime: ₹24 lakh", () => {
    expect(incomeTax(24_00_000, "new").total).toBe(3_12_000);
  });
  it("old regime: ₹15 lakh", () => {
    expect(incomeTax(15_00_000, "old").total).toBe(2_73_000);
  });
  it("old regime: rebate up to ₹5 lakh", () => {
    expect(incomeTax(5_00_000, "old").total).toBe(0);
    expect(incomeTax(5_00_010, "old").total).toBeGreaterThan(12_000);
  });
  it("surcharge applies above ₹50 lakh with marginal relief", () => {
    const at = incomeTax(50_00_000, "new");
    const just = incomeTax(50_10_000, "new");
    expect(at.surcharge).toBe(0);
    // Extra tax + surcharge on ₹10,000 of extra income cannot exceed ₹10,000 (before cess).
    expect(just.total - at.total).toBeLessThanOrEqual(10_400 + 1);
  });
});

describe("salary structure", () => {
  it("totals exactly to the CTC and keeps basic at half of gross", () => {
    const s = buildSalaryStructure({ annualCtc: 12_00_000, city: "Hyderabad", state: "Telangana" });
    expect(s.ctcAnnual).toBe(12_00_000);
    const basic = s.earnings.find((e) => e.key === "basic")!.monthly;
    expect(Math.abs(basic - s.fixedGrossMonthly / 2)).toBeLessThanOrEqual(1);
    expect(s.codeWages.compliant).toBe(true);
  });

  it("caps employer PF at 12% of the ₹25,000 ceiling (since 17 Sep 2026)", () => {
    const s = buildSalaryStructure({ annualCtc: 40_00_000, city: "Pune", state: "Maharashtra" });
    const pf = s.employer.find((e) => e.key === "employerPf")!;
    expect(PF.wageCeiling).toBe(25_000);
    expect(pf.monthly).toBe(3_000);
    expect(s.ctcAnnual).toBe(40_00_000);
  });

  it("PF on actual basic when chosen", () => {
    const s = buildSalaryStructure({ annualCtc: 40_00_000, pfMode: "actual" });
    const basic = s.earnings.find((e) => e.key === "basic")!.monthly;
    expect(s.employer.find((e) => e.key === "employerPf")!.monthly).toBe(Math.round(basic * 0.12));
  });

  it("uses 50% HRA in the eight listed cities, 40% elsewhere", () => {
    expect(isFiftyPercentHraCity("Bangalore")).toBe(true);
    expect(isFiftyPercentHraCity("Jaipur")).toBe(false);
    const blr = buildSalaryStructure({ annualCtc: 10_00_000, city: "Bengaluru" });
    const jpr = buildSalaryStructure({ annualCtc: 10_00_000, city: "Jaipur" });
    const ratio = (s: typeof blr) => s.earnings.find((e) => e.key === "hra")!.monthly / s.earnings.find((e) => e.key === "basic")!.monthly;
    expect(ratio(blr)).toBeCloseTo(0.5, 2);
    expect(ratio(jpr)).toBeCloseTo(0.4, 2);
  });

  it("applies ESI and flags statutory bonus for low wages", () => {
    const s = buildSalaryStructure({ annualCtc: 2_40_000, state: "Karnataka" });
    expect(s.esiApplicable).toBe(true);
    expect(s.employer.some((e) => e.key === "employerEsi")).toBe(true);
    expect(s.bonusEligible).toBe(true);
    expect(s.warnings.join(" ")).toMatch(/statutory bonus/i);
    expect(s.ctcAnnual).toBe(2_40_000);
  });

  it("no ESI above ₹21,000 gross", () => {
    const s = buildSalaryStructure({ annualCtc: 6_00_000 });
    expect(s.esiApplicable).toBe(false);
  });

  it("warns when PF is switched off for a wage under the ceiling", () => {
    const s = buildSalaryStructure({ annualCtc: 4_00_000, pfMode: "none" });
    expect(s.warnings.join(" ")).toMatch(/must be enrolled/);
  });

  it("flags the Labour Codes 50% rule when basic is low", () => {
    const s = buildSalaryStructure({ annualCtc: 12_00_000, basicPct: 30, hraPctOfBasic: 50, ltaAnnual: 60_000 });
    expect(s.warnings.join(" ")).toMatch(/Labour Codes/);
  });

  it("variable pay sits outside monthly gross", () => {
    const s = buildSalaryStructure({ annualCtc: 20_00_000, variablePct: 10 });
    expect(s.variableAnnual).toBe(2_00_000);
    expect(s.ctcAnnual).toBe(20_00_000);
  });

  it("renders an annexure table with the total CTC", () => {
    const s = buildSalaryStructure({ annualCtc: 12_00_000, state: "Telangana", city: "Hyderabad" });
    const t = salaryAnnexureText(s);
    expect(t).toContain("| Component | Monthly | Annual |");
    expect(t).toContain("₹12,00,000");
    expect(t).toMatch(/Profession tax \(Telangana\)/);
  });
});

describe("profession tax", () => {
  it("Karnataka: nil below ₹25,000, ₹200, ₹300 in February", () => {
    expect(professionalTaxMonthly("Karnataka", 24_000).amount).toBe(0);
    expect(professionalTaxMonthly("Karnataka", 50_000).amount).toBe(200);
    expect(professionalTaxMonthly("Karnataka", 50_000, { month: 2 }).amount).toBe(300);
  });
  it("Maharashtra: women nil up to ₹25,000", () => {
    expect(professionalTaxMonthly("Maharashtra", 20_000, { female: true }).amount).toBe(0);
    expect(professionalTaxMonthly("Maharashtra", 20_000).amount).toBe(200);
  });
  it("Telangana bands", () => {
    expect(professionalTaxMonthly("Telangana", 15_000).amount).toBe(0);
    expect(professionalTaxMonthly("Telangana", 18_000).amount).toBe(150);
    expect(professionalTaxMonthly("Telangana", 40_000).amount).toBe(200);
  });
  it("no PT in Delhi; manual in Tamil Nadu", () => {
    expect(professionalTaxMonthly("Delhi", 1_00_000).mode).toBe("none");
    expect(professionalTaxMonthly("Tamil Nadu", 1_00_000).mode).toBe("manual");
  });
});

describe("payslip", () => {
  it("pro-rates earnings for loss of pay", () => {
    const s = buildSalaryStructure({ annualCtc: 12_00_000, state: "Telangana" });
    const full = buildPayslip({ structure: s, month: 11, year: 2026 });
    const lop = buildPayslip({ structure: s, month: 11, year: 2026, lopDays: 3 });
    expect(full.daysInPeriod).toBe(30);
    expect(lop.paidDays).toBe(27);
    expect(lop.gross).toBeLessThan(full.gross);
    expect(Math.abs(lop.gross - (full.gross * 27) / 30)).toBeLessThan(5);
    expect(full.net).toBe(full.gross - full.totalDeductions);
  });
  it("uses the given TDS and marks it as actual", () => {
    const s = buildSalaryStructure({ annualCtc: 12_00_000 });
    const p = buildPayslip({ structure: s, month: 4, year: 2026, tds: 1234 });
    expect(p.deductions.find((d) => d.label === "Income tax (TDS)")!.amount).toBe(1234);
  });
});

describe("gratuity", () => {
  it("counts more than six months as a full year", () => {
    const g = gratuity(30_000, { years: 5, months: 7, days: 0 });
    expect(g.countedYears).toBe(6);
    expect(g.amount).toBe(Math.round((30_000 * 15 * 6) / 26));
  });
  it("needs five years, or one for fixed-term", () => {
    expect(gratuity(30_000, { years: 4, months: 11, days: 0 }).eligible).toBe(false);
    expect(gratuity(30_000, { years: 1, months: 2, days: 0 }, { fixedTerm: true }).eligible).toBe(true);
  });
  it("caps at ₹20 lakh", () => {
    const g = gratuity(5_00_000, { years: 30, months: 0, days: 0 });
    expect(g.amount).toBe(20_00_000);
    expect(g.capped).toBe(true);
  });
  it("service period", () => {
    expect(serviceBetween("2021-01-01", "2026-07-31")).toEqual({ years: 5, months: 7, days: 0 });
  });
});

describe("full and final", () => {
  it("is due within 2 working days and computes notice recovery only when allowed", () => {
    expect(addWorkingDays("2026-12-04", 2)).toBe("2026-12-07");
    const base = {
      monthlyGross: 60_000,
      monthlyBasic: 30_000,
      joiningDate: "2020-01-01",
      lastWorkingDay: "2026-12-04",
      unpaidDays: 4,
      leaveDaysToEncash: 10,
      noticeDaysRequired: 60,
      noticeDaysServed: 30,
      separation: "resignation" as const,
      tds: 5_000,
    };
    const noRecovery = fullAndFinal(base);
    const recovery = fullAndFinal({ ...base, recoverShortNotice: true });
    expect(noRecovery.lines.some((l) => /unserved notice/.test(l.label))).toBe(false);
    expect(recovery.lines.find((l) => /unserved notice/.test(l.label))!.amount).toBe(60_000);
    expect(noRecovery.gratuity.eligible).toBe(true);
    expect(noRecovery.wagesDueBy).toBe("2026-12-07");
    expect(noRecovery.net).toBe(noRecovery.totalEarnings - noRecovery.totalDeductions);
  });
  it("company pays notice when it terminates without notice", () => {
    const r = fullAndFinal({
      monthlyGross: 60_000,
      monthlyBasic: 30_000,
      joiningDate: "2025-01-01",
      lastWorkingDay: "2026-06-30",
      unpaidDays: 0,
      noticeDaysRequired: 30,
      noticeDaysServed: 0,
      separation: "termination",
    });
    expect(r.lines.find((l) => /in lieu of notice/.test(l.label))!.amount).toBe(60_000);
    expect(r.gratuity.eligible).toBe(false);
  });
});

describe("the deductions line for a company", () => {
  it("names the company's own state, never another one", () => {
    expect(deductionsNote("Telangana")).toBe("PF, Telangana profession tax and estimated TDS");
    expect(deductionsNote("Karnataka")).toContain("Karnataka");
  });
  it("says when a state has none, when it isn't worked out, and when the state isn't known", () => {
    expect(deductionsNote("Delhi")).toBe("PF and estimated TDS. Delhi has no profession tax.");
    expect(deductionsNote("Kerala")).toBe("PF and estimated TDS. Profession tax for Kerala isn't worked out here.");
    expect(deductionsNote("")).toBe("PF and estimated TDS. Add the company's address for profession tax.");
  });
});
