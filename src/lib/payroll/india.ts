/**
 * Indian payroll calculators: salary structure (CTC breakup), monthly payslip, income-tax estimate,
 * gratuity and full-and-final settlement.
 *
 * Pure functions, no I/O. The numbers come from ./india-rules, where each has a source. Every result carries
 * `warnings` (something is probably wrong or non-compliant) and `notes` (what this does not cover), and the
 * documents print them, so nobody mistakes an estimate for a certified computation.
 */
import {
  BONUS,
  ESI,
  GRATUITY,
  INCOME_TAX,
  LABOUR_CODES,
  PF,
  PT_ANNUAL_CAP,
  ptRules,
  type TaxRegime,
} from "./india-rules";

const r0 = (n: number) => Math.round(n);
/** ESIC rounds contributions up to the next rupee. */
const ceilRupee = (n: number) => Math.ceil(n - 1e-9);

/* ================================================================ income tax */

function slabTax(income: number, regime: TaxRegime): number {
  let tax = 0;
  let lower = 0;
  for (const [upper, rate] of INCOME_TAX.slabs[regime]) {
    if (income <= lower) break;
    tax += (Math.min(income, upper) - lower) * rate;
    lower = upper;
  }
  return tax;
}

export interface TaxBreakup {
  regime: TaxRegime;
  taxableIncome: number;
  slabTax: number;
  rebate: number;
  surcharge: number;
  cess: number;
  total: number;
}

/** Tax on total income for one tax year, with rebate, marginal relief, surcharge and cess. Resident individual below 60. */
export function incomeTax(taxableIncome: number, regime: TaxRegime): TaxBreakup {
  const income = Math.max(0, Math.floor(taxableIncome / 10) * 10); // income is rounded to the nearest ten rupees
  const base = slabTax(income, regime);
  const rb = INCOME_TAX.rebate[regime];
  let rebate = 0;
  if (income <= rb.incomeLimit) rebate = Math.min(base, rb.max);
  else if (regime === "new") {
    // Marginal relief: tax payable may not exceed the income above the rebate limit.
    const excess = income - rb.incomeLimit;
    if (base > excess) rebate = base - excess;
  }
  const afterRebate = base - rebate;

  let surcharge = 0;
  for (const [threshold, rate] of INCOME_TAX.surcharge[regime]) {
    if (income > threshold) {
      surcharge = afterRebate * rate;
      // Marginal relief: tax + surcharge may not exceed tax at the threshold plus the income above it.
      const lowerRate = INCOME_TAX.surcharge[regime].find(([t]) => t < threshold)?.[1] ?? 0;
      const atThreshold = slabTax(threshold, regime) * (1 + lowerRate);
      const cap = atThreshold + (income - threshold);
      if (afterRebate + surcharge > cap) surcharge = Math.max(0, cap - afterRebate);
      break;
    }
  }
  const cess = (afterRebate + surcharge) * INCOME_TAX.cess;
  return {
    regime,
    taxableIncome: income,
    slabTax: r0(base),
    rebate: r0(rebate),
    surcharge: r0(surcharge),
    cess: r0(cess),
    total: r0(afterRebate + surcharge + cess),
  };
}

/* ========================================================== salary structure */

export type PfMode = "ceiling" | "actual" | "none";

export interface SalaryInput {
  annualCtc: number;
  /** Share of CTC that is variable / performance pay (0–100). Paid only if earned; not part of monthly salary. */
  variablePct?: number;
  /** Basic (plus DA) as a share of fixed monthly gross. Default 50%, which keeps the Labour Codes' 50% rule safe. */
  basicPct?: number;
  /** City of work, for the HRA percentage (50% in the eight listed cities, else 40%). */
  city?: string;
  /** State of work, for profession tax. */
  state?: string;
  /** HRA as a share of basic. Defaults to 50% in a listed city, else 40%. */
  hraPctOfBasic?: number;
  /** Leave travel allowance per year (paid as a fixed component). */
  ltaAnnual?: number;
  pfMode?: PfMode;
  /** 12% normally; 10% for establishments allowed the reduced rate. */
  pfRate?: number;
  /** Is the establishment covered by ESI (10+ employees in a notified area)? */
  esiCovered?: boolean;
  /** Employee is a person with disability (ESI ceiling ₹25,000). */
  disabled?: boolean;
  /** Show the gratuity provision inside CTC (common). If false, gratuity is still payable by law but not shown in CTC. */
  gratuityInCtc?: boolean;
  /** Employer NPS contribution as a % of basic. */
  employerNpsPct?: number;
  /** Include statutory bonus as a monthly component when the employee is eligible. */
  statutoryBonus?: boolean;
  regime?: TaxRegime;
  /** Old regime only: deductions such as s.80C-type investments (excluding employee PF), health insurance, etc. */
  oldRegimeDeductions?: number;
  /** Old regime only: rent paid per month, for the HRA exemption. */
  rentPerMonth?: number;
}

export interface SalaryLine {
  key: string;
  label: string;
  monthly: number;
  annual: number;
  note?: string;
}

export interface SalaryStructure {
  input: Required<Pick<SalaryInput, "annualCtc">> & SalaryInput;
  earnings: SalaryLine[];
  fixedGrossMonthly: number;
  fixedGrossAnnual: number;
  variableAnnual: number;
  employer: SalaryLine[];
  employerAnnual: number;
  ctcAnnual: number;
  deductions: SalaryLine[];
  netMonthly: number;
  pfWageMonthly: number;
  esiApplicable: boolean;
  bonusEligible: boolean;
  /** Labour Codes wage test. */
  codeWages: { totalRemuneration: number; exclusions: number; wages: number; addedBack: number; compliant: boolean };
  tax: TaxBreakup;
  taxOtherRegime: TaxBreakup;
  hraExemptAnnual: number;
  pt: { monthly: number; february?: number; mode: "monthly" | "none" | "manual"; note?: string };
  warnings: string[];
  notes: string[];
}

function pfCalc(basic: number, mode: PfMode, rate: number) {
  if (mode === "none") return { wage: 0, employee: 0, employer: 0, eps: 0 };
  const capped = Math.min(basic, PF.wageCeiling);
  const wage = mode === "actual" ? basic : capped;
  const employee = r0(wage * rate);
  const employer = r0(wage * rate);
  const eps = rate === PF.employerRate ? r0(capped * PF.epsRate) : 0;
  return { wage, employee, employer, eps };
}

function esiCovers(gross: number, input: SalaryInput) {
  if (input.esiCovered === false) return false;
  return gross <= (input.disabled ? ESI.wageCeilingDisabled : ESI.wageCeiling);
}

function bonusMonthly(basic: number, input: SalaryInput): { eligible: boolean; amount: number } {
  const eligible = basic <= BONUS.eligibilityCeiling;
  if (!eligible || !input.statutoryBonus) return { eligible, amount: 0 };
  return { eligible, amount: r0(Math.min(basic, BONUS.calculationCeiling) * BONUS.minRate) };
}

export function isFiftyPercentHraCity(city = ""): boolean {
  const c = city.trim().toLowerCase();
  const alias: Record<string, string> = { bangalore: "bengaluru", bombay: "mumbai", madras: "chennai", calcutta: "kolkata", "new delhi": "delhi", gurugram: "", noida: "" };
  const norm = alias[c] ?? c;
  return INCOME_TAX.hraFiftyPercentCities.some((x) => x.toLowerCase() === norm);
}

export function professionalTaxMonthly(state: string, monthlyGross: number, opts: { month?: number; female?: boolean } = {}) {
  const rules = ptRules(state);
  if (rules.mode !== "monthly" || !rules.slabs) return { amount: 0, mode: rules.mode, note: rules.note, source: rules.source };
  const slabs = opts.female && rules.slabsWomen ? rules.slabsWomen : rules.slabs;
  const slab = slabs.find((s) => monthlyGross <= s.upTo) ?? slabs[slabs.length - 1]!;
  let amount = slab.tax;
  const top = slabs[slabs.length - 1]!;
  if (opts.month === 2 && rules.februaryTopSlab && slab === top && amount > 0) amount = rules.februaryTopSlab;
  return { amount, mode: rules.mode, note: rules.note, source: rules.source };
}

/** What the monthly deductions on the team page are made of, for the state the company is in. */
export function deductionsNote(state: string): string {
  const base = "PF and estimated TDS.";
  if (!state) return `${base} Add the company's address for profession tax.`;
  const { mode } = ptRules(state);
  if (mode === "none") return `${base} ${state} has no profession tax.`;
  if (mode !== "monthly") return `${base} Profession tax for ${state} isn't worked out here.`;
  return `PF, ${state} profession tax and estimated TDS`;
}

/**
 * Break an annual CTC into a monthly salary structure. CTC here = fixed gross + employer PF + employer ESI
 * + gratuity provision (if shown) + employer NPS + variable pay. Rounded to the rupee; monthly = annual / 12.
 */
export function buildSalaryStructure(raw: SalaryInput): SalaryStructure {
  const input: SalaryStructure["input"] = {
    variablePct: 0,
    basicPct: 50,
    pfMode: "ceiling",
    pfRate: PF.employeeRate,
    esiCovered: true,
    gratuityInCtc: true,
    employerNpsPct: 0,
    ltaAnnual: 0,
    regime: "new",
    statutoryBonus: false,
    ...raw,
    annualCtc: Math.max(0, Number(raw.annualCtc) || 0),
  };
  const warnings: string[] = [];
  const notes: string[] = [];
  const ctc = input.annualCtc;
  const variableAnnual = r0((ctc * Math.min(100, Math.max(0, input.variablePct ?? 0))) / 100);
  const fixedCtc = ctc - variableAnnual;
  const basicShare = Math.min(1, Math.max(0.1, (input.basicPct ?? 50) / 100));
  const hraShare =
    input.hraPctOfBasic !== undefined ? input.hraPctOfBasic / 100 : isFiftyPercentHraCity(input.city) ? 0.5 : 0.4;
  const pfMode = input.pfMode ?? "ceiling";
  const pfRate = input.pfRate ?? PF.employeeRate;
  const npsShare = Math.min(INCOME_TAX.employerNpsCap.new, Math.max(0, (input.employerNpsPct ?? 0) / 100));
  const ltaMonthly = (input.ltaAnnual ?? 0) / 12;

  // Annual employer cost for a monthly gross G (excluding ESI, which has a cliff at the ceiling).
  const costFor = (g: number, withEsi: boolean) => {
    const basic = g * basicShare;
    const pf = pfCalc(basic, pfMode, pfRate);
    const esi = withEsi && esiCovers(g, input) ? g * ESI.employerRate : 0;
    const grat = input.gratuityInCtc ? basic * 12 * GRATUITY.ctcProvisionRate : 0;
    return 12 * (g + pf.employer + esi + basic * npsShare) + grat;
  };
  const solve = (withEsi: boolean) => {
    let lo = 0;
    let hi = fixedCtc / 12;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (costFor(mid, withEsi) <= fixedCtc) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  let gross = solve(false);
  if (esiCovers(gross, input)) gross = solve(true);
  gross = Math.floor(gross);

  const basic = r0(gross * basicShare);
  const hra = r0(basic * hraShare);
  const lta = r0(ltaMonthly);
  const bonus = bonusMonthly(basic, input);
  let special = gross - basic - hra - lta - bonus.amount;
  if (special < 0) {
    warnings.push("Basic, HRA and other fixed parts add up to more than the gross salary. Lower the HRA or LTA.");
    special = 0;
  }
  const pf = pfCalc(basic, pfMode, pfRate);
  const esiApplicable = esiCovers(gross, input);
  const esiEmployer = esiApplicable ? ceilRupee(gross * ESI.employerRate) : 0;
  const esiEmployee = esiApplicable ? ceilRupee(gross * ESI.employeeRate) : 0;
  const gratuityAnnual = input.gratuityInCtc ? r0(basic * 12 * GRATUITY.ctcProvisionRate) : 0;
  const npsMonthly = r0(basic * npsShare);

  const employer: SalaryLine[] = [];
  if (pf.employer) employer.push({ key: "employerPf", label: `Employer PF (${(pfRate * 100).toFixed(0)}%)`, monthly: pf.employer, annual: pf.employer * 12, note: pf.eps ? `of which pension (EPS) ₹${pf.eps.toLocaleString("en-IN")}` : undefined });
  if (esiEmployer) employer.push({ key: "employerEsi", label: "Employer ESI (3.25%)", monthly: esiEmployer, annual: esiEmployer * 12 });
  if (npsMonthly) employer.push({ key: "employerNps", label: `Employer NPS (${(npsShare * 100).toFixed(0)}% of basic)`, monthly: npsMonthly, annual: npsMonthly * 12 });
  if (gratuityAnnual) employer.push({ key: "gratuity", label: "Gratuity (provision, 4.81% of basic)", monthly: r0(gratuityAnnual / 12), annual: gratuityAnnual, note: "Paid on exit only if eligible" });
  const employerAnnual = employer.reduce((s, l) => s + l.annual, 0);

  // Put any rounding difference into the annual special allowance so the CTC totals exactly.
  const fixedGrossAnnualRaw = gross * 12;
  const diff = fixedCtc - (fixedGrossAnnualRaw + employerAnnual);
  const specialAnnual = special * 12 + diff;

  const earnings: SalaryLine[] = [
    { key: "basic", label: "Basic salary", monthly: basic, annual: basic * 12 },
    { key: "hra", label: "House rent allowance", monthly: hra, annual: hra * 12 },
  ];
  if (lta) earnings.push({ key: "lta", label: "Leave travel allowance", monthly: lta, annual: lta * 12 });
  if (bonus.amount) earnings.push({ key: "bonus", label: "Statutory bonus (monthly, 8.33%)", monthly: bonus.amount, annual: bonus.amount * 12 });
  earnings.push({ key: "special", label: "Special allowance", monthly: r0(specialAnnual / 12), annual: specialAnnual });
  const fixedGrossAnnual = earnings.reduce((s, l) => s + l.annual, 0);
  const fixedGrossMonthly = gross;

  // Deductions (monthly, at full attendance).
  const ptInfo = professionalTaxMonthly(input.state ?? "", gross);
  const ptFeb = professionalTaxMonthly(input.state ?? "", gross, { month: 2 });
  const ptAnnual = ptInfo.mode === "monthly" ? Math.min(PT_ANNUAL_CAP, ptInfo.amount * 11 + ptFeb.amount) : 0;

  // Tax (both regimes, so the employee can compare).
  const annualGrossForTax = fixedGrossAnnual + variableAnnual;
  const npsAnnual = npsMonthly * 12;
  const metro = isFiftyPercentHraCity(input.city);
  const rentAnnual = (input.rentPerMonth ?? 0) * 12;
  const hraExemptAnnual = rentAnnual
    ? Math.max(0, Math.min(hra * 12, rentAnnual - 0.1 * basic * 12, (metro ? 0.5 : 0.4) * basic * 12))
    : 0;
  const taxable = (regime: TaxRegime) => {
    const npsDed = Math.min(npsAnnual, basic * 12 * INCOME_TAX.employerNpsCap[regime]);
    // Employer NPS is part of salary income, then deducted.
    let t = annualGrossForTax + npsAnnual - npsDed - INCOME_TAX.standardDeduction[regime];
    if (regime === "old") {
      const c80 = Math.min(1_50_000, pf.employee * 12 + (input.oldRegimeDeductions ?? 0));
      t -= hraExemptAnnual + ptAnnual + c80;
    }
    return Math.max(0, t);
  };
  const regime = input.regime ?? "new";
  const tax = incomeTax(taxable(regime), regime);
  const taxOtherRegime = incomeTax(taxable(regime === "new" ? "old" : "new"), regime === "new" ? "old" : "new");
  const tdsMonthly = r0(tax.total / 12);

  const deductions: SalaryLine[] = [];
  if (pf.employee) deductions.push({ key: "employeePf", label: `Employee PF (${(pfRate * 100).toFixed(0)}%)`, monthly: pf.employee, annual: pf.employee * 12 });
  if (esiEmployee) deductions.push({ key: "employeeEsi", label: "Employee ESI (0.75%)", monthly: esiEmployee, annual: esiEmployee * 12 });
  if (ptInfo.mode === "monthly") deductions.push({ key: "pt", label: `Profession tax (${input.state})`, monthly: ptInfo.amount, annual: ptAnnual, note: ptFeb.amount !== ptInfo.amount ? `₹${ptFeb.amount} in February` : undefined });
  deductions.push({ key: "tds", label: `Income tax (TDS, ${regime} regime, estimate)`, monthly: tdsMonthly, annual: tax.total });
  const netMonthly = gross - deductions.reduce((s, d) => s + d.monthly, 0);

  // Labour Codes 50% wage test. Conservative reading: employer PF counts in total remuneration;
  // HRA, LTA (travel concession), statutory bonus and employer PF are exclusions; special allowance is wages.
  const totalRemuneration = gross + pf.employer;
  const exclusions = hra + lta + bonus.amount + pf.employer;
  const half = totalRemuneration * LABOUR_CODES.wageExclusionCap;
  const addedBack = Math.max(0, exclusions - half);
  const wagesBase = basic + r0(specialAnnual / 12);
  const codeWages = { totalRemuneration, exclusions, wages: r0(wagesBase + addedBack), addedBack: r0(addedBack), compliant: addedBack === 0 };

  // Warnings and notes.
  if (basicShare < 0.5)
    warnings.push(
      `Basic is ${Math.round(basicShare * 100)}% of gross. Under the Labour Codes (in force from 21 Nov 2025), if HRA, conveyance, employer PF and other excluded items exceed half of total pay, the excess is treated as wages for gratuity and other dues. Many employers now keep basic at 50%.`,
    );
  if (!codeWages.compliant)
    warnings.push(`Excluded items exceed 50% of total pay by ₹${codeWages.addedBack.toLocaleString("en-IN")} a month. That amount counts as wages under the Labour Codes.`);
  if (pfMode === "none" && basic <= PF.wageCeiling)
    warnings.push(
      `PF is switched off, but basic (₹${basic.toLocaleString("en-IN")}) is within the ₹${PF.wageCeiling.toLocaleString("en-IN")} PF wage ceiling. If your establishment is covered by PF (20+ employees), this employee must be enrolled.`,
    );
  if (pfMode === "none" && basic > PF.wageCeiling)
    notes.push(
      `PF is off. That is allowed only if the establishment is not covered or the employee is an 'excluded employee' (PF wages above ₹${PF.wageCeiling.toLocaleString("en-IN")} when first joining and never a PF member before).`,
    );
  if (special > basic)
    notes.push("Special allowance is larger than basic. If it is paid to everyone, PF authorities may treat it as basic for PF (Supreme Court, Vivekananda Vidyamandir, 2019).");
  if (bonus.eligible && !input.statutoryBonus)
    warnings.push(
      `This employee earns up to ₹${BONUS.eligibilityCeiling.toLocaleString("en-IN")} a month, so statutory bonus (at least 8.33% of ₹${BONUS.calculationCeiling.toLocaleString("en-IN")} or the minimum wage) is payable each year if your establishment has 20+ employees. Add it to CTC or pay it separately.`,
    );
  if (esiApplicable)
    notes.push("ESI applies because gross is within ₹21,000. Coverage continues to the end of the contribution period (Apr–Sep or Oct–Mar) even after a raise.");
  if (ptInfo.mode === "manual") notes.push(ptInfo.note ?? "Enter profession tax manually for this State.");
  if (!input.state) notes.push("No State given, so profession tax is not included.");
  if (variableAnnual) notes.push("Variable pay is paid only if earned under the variable pay policy and is not part of the monthly gross. Income tax shown assumes it is paid in full.");
  if (input.gratuityInCtc) notes.push("Gratuity is shown as a provision. It is paid only on exit after 5 years of continuous service (1 year for fixed-term staff), or on death or disablement.");
  notes.push("Employer PF admin and EDLI charges (about 1% of PF wages) are an employer cost and are not shown in CTC.");
  notes.push(`Income tax is an estimate for tax year ${INCOME_TAX.taxYear} for a resident below 60, using the ${regime} regime. Actual TDS depends on the employee's declarations (Form 124) and other income.`);
  notes.push("Minimum wage: check that basic + DA is not below your State's minimum wage for the role.");

  const ctcAnnual = fixedGrossAnnual + employerAnnual + variableAnnual;
  return {
    input,
    earnings,
    fixedGrossMonthly,
    fixedGrossAnnual,
    variableAnnual,
    employer,
    employerAnnual,
    ctcAnnual,
    deductions,
    netMonthly,
    pfWageMonthly: pf.wage,
    esiApplicable,
    bonusEligible: bonus.eligible,
    codeWages,
    tax,
    taxOtherRegime,
    hraExemptAnnual: r0(hraExemptAnnual),
    pt: { monthly: ptInfo.amount, february: ptFeb.amount, mode: ptInfo.mode, note: ptInfo.note },
    warnings,
    notes,
  };
}

/* ================================================================== payslip */

export interface PayslipInput {
  structure: SalaryStructure;
  /** Calendar month 1–12 and year of the pay period. */
  month: number;
  year: number;
  /** Days in the pay period (default: calendar days). */
  daysInPeriod?: number;
  /** Loss-of-pay days. */
  lopDays?: number;
  arrears?: number;
  otherEarnings?: number;
  otherDeductions?: number;
  /** Override computed TDS (e.g. the figure from your payroll provider). */
  tds?: number;
  /** Override computed PT (for manual-PT States). */
  pt?: number;
  female?: boolean;
}

export interface Payslip {
  periodLabel: string;
  daysInPeriod: number;
  paidDays: number;
  lopDays: number;
  earnings: Array<{ label: string; amount: number }>;
  deductions: Array<{ label: string; amount: number }>;
  gross: number;
  totalDeductions: number;
  net: number;
  employerContributions: Array<{ label: string; amount: number }>;
  warnings: string[];
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function daysInMonth(month: number, year: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function buildPayslip(p: PayslipInput): Payslip {
  const s = p.structure;
  const days = p.daysInPeriod ?? daysInMonth(p.month, p.year);
  const lop = Math.min(days, Math.max(0, p.lopDays ?? 0));
  const paid = days - lop;
  const factor = days ? paid / days : 0;
  const warnings: string[] = [];
  const earnings = s.earnings.map((e) => ({ label: e.label, amount: r0(e.monthly * factor) }));
  if (p.arrears) earnings.push({ label: "Arrears", amount: r0(p.arrears) });
  if (p.otherEarnings) earnings.push({ label: "Other earnings", amount: r0(p.otherEarnings) });
  const gross = earnings.reduce((t, e) => t + e.amount, 0);
  const basicPaid = r0((s.earnings.find((e) => e.key === "basic")?.monthly ?? 0) * factor);

  const deductions: Array<{ label: string; amount: number }> = [];
  const employerContributions: Array<{ label: string; amount: number }> = [];
  const mode = s.input.pfMode ?? "ceiling";
  const rate = s.input.pfRate ?? PF.employeeRate;
  if (mode !== "none") {
    const pf = pfCalc(basicPaid, mode, rate);
    deductions.push({ label: `Provident fund (employee ${(rate * 100).toFixed(0)}%)`, amount: pf.employee });
    employerContributions.push({ label: "PF (employer, of which EPS " + `₹${pf.eps.toLocaleString("en-IN")})`, amount: pf.employer });
  }
  if (s.esiApplicable) {
    // ESI is on wages actually paid, including arrears/other earnings.
    deductions.push({ label: "ESI (employee 0.75%)", amount: ceilRupee(gross * ESI.employeeRate) });
    employerContributions.push({ label: "ESI (employer 3.25%)", amount: ceilRupee(gross * ESI.employerRate) });
  }
  const ptCalc = professionalTaxMonthly(s.input.state ?? "", gross, { month: p.month, female: p.female });
  const pt = p.pt ?? (ptCalc.mode === "monthly" ? ptCalc.amount : 0);
  if (pt) deductions.push({ label: "Profession tax", amount: pt });
  if (ptCalc.mode === "manual" && p.pt === undefined) warnings.push(ptCalc.note ?? "Enter profession tax for this State.");
  const tds = p.tds ?? (s.deductions.find((d) => d.key === "tds")?.monthly ?? 0);
  deductions.push({ label: p.tds !== undefined ? "Income tax (TDS)" : "Income tax (TDS, estimated)", amount: r0(tds) });
  if (p.otherDeductions) deductions.push({ label: "Other deductions", amount: r0(p.otherDeductions) });
  if (p.tds === undefined) warnings.push("TDS is estimated from the salary structure. Use the figure from your payroll provider or CA for the actual payslip.");

  const totalDeductions = deductions.reduce((t, d) => t + d.amount, 0);
  return {
    periodLabel: `${MONTH_NAMES[p.month - 1]} ${p.year}`,
    daysInPeriod: days,
    paidDays: paid,
    lopDays: lop,
    earnings,
    deductions,
    gross,
    totalDeductions,
    net: gross - totalDeductions,
    employerContributions,
    warnings,
  };
}

/* ================================================================= gratuity */

export interface ServicePeriod {
  years: number;
  months: number;
  days: number;
}

export function serviceBetween(fromIso: string, toIso: string): ServicePeriod {
  const a = new Date(`${fromIso}T00:00:00Z`);
  const b = new Date(`${toIso}T00:00:00Z`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || b < a) return { years: 0, months: 0, days: 0 };
  b.setUTCDate(b.getUTCDate() + 1); // the last working day counts as served
  let years = b.getUTCFullYear() - a.getUTCFullYear();
  let months = b.getUTCMonth() - a.getUTCMonth();
  let days = b.getUTCDate() - a.getUTCDate();
  if (days < 0) {
    months -= 1;
    days += new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), 0)).getUTCDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return { years, months, days };
}

export interface GratuityResult {
  eligible: boolean;
  countedYears: number;
  amount: number;
  capped: boolean;
  reason: string;
}

/**
 * Gratuity = 15/26 × last drawn monthly wages × completed years (part-year over 6 months counts as one).
 * `monthlyWages` = basic + DA (or the Labour Codes wage figure if the 50% rule adds to it).
 */
export function gratuity(monthlyWages: number, service: ServicePeriod, opts: { fixedTerm?: boolean; deathOrDisablement?: boolean } = {}): GratuityResult {
  const min = opts.fixedTerm ? GRATUITY.minYearsFixedTerm : GRATUITY.minYears;
  const countedYears = service.years + (service.months >= 6 && (service.months > 6 || service.days > 0) ? 1 : 0);
  const eligible = opts.deathOrDisablement || service.years >= min;
  if (!eligible) {
    return {
      eligible: false,
      countedYears,
      amount: 0,
      capped: false,
      reason: `Needs ${min} year${min === 1 ? "" : "s"} of continuous service${opts.fixedTerm ? " (fixed-term)" : ""}; served ${service.years} years ${service.months} months. (Some High Courts count 4 years and 240 days as 5 years; check with your lawyer if close.)`,
    };
  }
  const raw = (monthlyWages * GRATUITY.daysPerYear * countedYears) / GRATUITY.monthDivisor;
  const capped = raw > GRATUITY.ceiling;
  return {
    eligible: true,
    countedYears,
    amount: r0(Math.min(raw, GRATUITY.ceiling)),
    capped,
    reason: `15/26 × ₹${monthlyWages.toLocaleString("en-IN")} × ${countedYears} years${capped ? `, capped at ₹${GRATUITY.ceiling.toLocaleString("en-IN")}` : ""}`,
  };
}

/* ======================================================= full and final */

export interface FnfInput {
  /** Monthly fixed earnings at full attendance (from the salary structure). */
  monthlyGross: number;
  monthlyBasic: number;
  joiningDate: string;
  lastWorkingDay: string;
  /** Days worked in the final month that are still unpaid. */
  unpaidDays: number;
  /** Leave days to encash under the leave policy / law. */
  leaveDaysToEncash?: number;
  /** Leave encashment per day: basic/26 (common), basic/30 or gross/30. */
  leaveBasis?: "basic26" | "basic30" | "gross30";
  noticeDaysRequired?: number;
  noticeDaysServed?: number;
  /** Who ended employment. If the company ended it without notice, it pays notice; if the employee left short, company may recover. */
  separation?: "resignation" | "termination" | "retirement" | "death" | "end-of-contract";
  /** Recover pay for the unserved notice (only if the appointment letter allows). */
  recoverShortNotice?: boolean;
  noticeBasis?: "gross" | "basic";
  fixedTerm?: boolean;
  bonusDue?: number;
  otherEarnings?: number;
  /** Advances, assets not returned, etc. Must be authorised deductions. */
  otherRecoveries?: number;
  tds?: number;
}

export interface FnfResult {
  lines: Array<{ label: string; amount: number; kind: "earning" | "deduction"; note?: string }>;
  totalEarnings: number;
  totalDeductions: number;
  net: number;
  gratuity: GratuityResult;
  wagesDueBy: string;
  gratuityDueBy: string;
  warnings: string[];
}

/** Adds working days (Mon–Sat) to a date; Sundays skipped. State holidays are not known here. */
export function addWorkingDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  let left = n;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCDay() !== 0) left--;
  }
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function fullAndFinal(f: FnfInput): FnfResult {
  const lines: FnfResult["lines"] = [];
  const warnings: string[] = [];
  const perDayGross = f.monthlyGross / 30;
  lines.push({ label: `Salary for ${f.unpaidDays} unpaid day(s) worked`, amount: r0(perDayGross * f.unpaidDays), kind: "earning", note: "gross ÷ 30 per day" });

  const leaveDays = f.leaveDaysToEncash ?? 0;
  if (leaveDays) {
    const basis = f.leaveBasis ?? "basic26";
    const perDay = basis === "gross30" ? f.monthlyGross / 30 : basis === "basic30" ? f.monthlyBasic / 30 : f.monthlyBasic / 26;
    lines.push({ label: `Leave encashment (${leaveDays} days)`, amount: r0(perDay * leaveDays), kind: "earning", note: basis === "basic26" ? "basic ÷ 26 per day" : basis === "basic30" ? "basic ÷ 30 per day" : "gross ÷ 30 per day" });
  }

  const required = f.noticeDaysRequired ?? 0;
  const served = f.noticeDaysServed ?? required;
  const short = Math.max(0, required - served);
  const noticePerDay = (f.noticeBasis === "basic" ? f.monthlyBasic : f.monthlyGross) / 30;
  if (short && f.separation === "termination") {
    lines.push({ label: `Pay in lieu of notice (${short} days)`, amount: r0(noticePerDay * short), kind: "earning" });
  } else if (short && f.separation === "resignation" && f.recoverShortNotice) {
    lines.push({ label: `Recovery for unserved notice (${short} days)`, amount: r0(noticePerDay * short), kind: "deduction", note: "only if the appointment letter provides for it" });
  }

  const service = serviceBetween(f.joiningDate, f.lastWorkingDay);
  const g = gratuity(f.monthlyBasic, service, { fixedTerm: f.fixedTerm || f.separation === "end-of-contract", deathOrDisablement: f.separation === "death" });
  if (g.amount) lines.push({ label: "Gratuity", amount: g.amount, kind: "earning", note: g.reason });
  if (f.bonusDue) lines.push({ label: "Bonus / variable pay due", amount: r0(f.bonusDue), kind: "earning" });
  if (f.otherEarnings) lines.push({ label: "Other dues (reimbursements, arrears)", amount: r0(f.otherEarnings), kind: "earning" });
  if (f.otherRecoveries) lines.push({ label: "Recoveries (advances, unreturned assets)", amount: r0(f.otherRecoveries), kind: "deduction", note: "only authorised deductions under the Code on Wages s.18" });
  if (f.tds) lines.push({ label: "Income tax (TDS)", amount: r0(f.tds), kind: "deduction" });
  else warnings.push("No TDS entered. Leave encashment, notice pay and taxable gratuity are salary income; compute TDS on the final settlement.");

  const totalEarnings = lines.filter((l) => l.kind === "earning").reduce((s, l) => s + l.amount, 0);
  const totalDeductions = lines.filter((l) => l.kind === "deduction").reduce((s, l) => s + l.amount, 0);
  const net = totalEarnings - totalDeductions;
  if (net < 0) warnings.push("Recoveries exceed dues. A net recovery from the employee needs their written agreement; you cannot withhold the relieving letter to force it.");
  if (!g.eligible && f.separation !== "death") warnings.push(g.reason);
  return {
    lines,
    totalEarnings,
    totalDeductions,
    net,
    gratuity: g,
    wagesDueBy: addWorkingDays(f.lastWorkingDay, LABOUR_CODES.finalWagesWorkingDays),
    gratuityDueBy: addDays(f.lastWorkingDay, 30),
    warnings,
  };
}

/* ============================================================ text output */

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** The salary structure as a document table (pipe syntax understood by the document renderer). */
export function salaryAnnexureText(s: SalaryStructure, opts: { heading?: string } = {}): string {
  const rows: string[] = [];
  rows.push("| Component | Monthly | Annual |");
  rows.push("|---|---:|---:|");
  for (const e of s.earnings) rows.push(`| ${e.label} | ${inr(e.monthly)} | ${inr(e.annual)} |`);
  rows.push(`| **A. Fixed gross salary** | **${inr(s.fixedGrossMonthly)}** | **${inr(s.fixedGrossAnnual)}** |`);
  for (const e of s.employer) rows.push(`| ${e.label} | ${inr(e.monthly)} | ${inr(e.annual)} |`);
  rows.push(`| **B. Employer contributions** | | **${inr(s.employerAnnual)}** |`);
  if (s.variableAnnual) rows.push(`| **C. Variable pay (target, if earned)** | | **${inr(s.variableAnnual)}** |`);
  rows.push(`| **Total cost to company (A + B${s.variableAnnual ? " + C" : ""})** | | **${inr(s.ctcAnnual)}** |`);
  const ded: string[] = ["", "| Estimated monthly deductions | Monthly |", "|---|---:|"];
  for (const d of s.deductions) ded.push(`| ${d.label}${d.note ? ` (${d.note})` : ""} | ${inr(d.monthly)} |`);
  ded.push(`| **Estimated take-home (before any loss of pay)** | **${inr(s.netMonthly)}** |`);
  const head = opts.heading ?? "**Annexure A: Salary structure**";
  const fine = [
    "",
    `Notes: ${s.notes.join(" ")}`,
    ...(s.warnings.length ? ["", `Check before issuing: ${s.warnings.join(" ")}`] : []),
  ];
  return [head, "", ...rows, ...ded, ...fine].join("\n");
}

export function payslipText(ps: Payslip): string {
  const n = Math.max(ps.earnings.length, ps.deductions.length);
  const rows = ["| Earnings | Amount | Deductions | Amount |", "|---|---:|---|---:|"];
  for (let i = 0; i < n; i++) {
    const e = ps.earnings[i];
    const d = ps.deductions[i];
    rows.push(`| ${e?.label ?? ""} | ${e ? inr(e.amount) : ""} | ${d?.label ?? ""} | ${d ? inr(d.amount) : ""} |`);
  }
  rows.push(`| **Gross earnings** | **${inr(ps.gross)}** | **Total deductions** | **${inr(ps.totalDeductions)}** |`);
  return rows.join("\n");
}

export function fnfText(r: FnfResult): string {
  const rows = ["| Item | Earnings | Deductions |", "|---|---:|---:|"];
  for (const l of r.lines) rows.push(`| ${l.label}${l.note ? ` (${l.note})` : ""} | ${l.kind === "earning" ? inr(l.amount) : ""} | ${l.kind === "deduction" ? inr(l.amount) : ""} |`);
  rows.push(`| **Total** | **${inr(r.totalEarnings)}** | **${inr(r.totalDeductions)}** |`);
  rows.push(`| **Net amount ${r.net >= 0 ? "payable to employee" : "recoverable from employee"}** | **${inr(Math.abs(r.net))}** | |`);
  return rows.join("\n");
}
