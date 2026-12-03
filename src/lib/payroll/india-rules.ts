/**
 * Indian payroll rules, with the source for each number.
 *
 * Every figure here is a statutory number that changes from time to time. Each carries the date we last
 * checked it and where it comes from, so the document screens can show "as of" and the source, and a reviewer
 * can see exactly what to re-check. Do not hard-code these numbers anywhere else.
 *
 * Last full review: 3 December 2026. See docs/DOCUMENT-RESEARCH.md for the research notes.
 */

export const RULES_CHECKED_ON = "2026-12-03";

export interface RuleSource {
  label: string;
  /** Primary or best available source. */
  ref: string;
  /** "settled" = in force and clear; "unsettled" = in force but interpretation differs; "check" = verify before relying. */
  status: "settled" | "unsettled" | "check";
}

/* --------------------------------------------------------------- provident fund */

export const PF = {
  /** Wage ceiling for mandatory PF, per month. ₹15,000 from 1 Sep 2014 to 16 Sep 2026. */
  wageCeiling: 25_000,
  wageCeilingFrom: "2026-09-17",
  previousWageCeiling: 15_000,
  employeeRate: 0.12,
  employerRate: 0.12,
  /** Reduced rate for establishments with fewer than 20 employees covered voluntarily, or notified classes. */
  reducedRate: 0.1,
  /** Employer share that goes to the pension scheme (EPS), always on the capped wage. */
  epsRate: 0.0833,
  /** EDLI premium and EPF administration charges are paid by the employer on PF wages (not part of the 12%). */
  edliRate: 0.005,
  adminRate: 0.005,
  /** Establishments with 20 or more employees must register. */
  coverageHeadcount: 20,
  sources: [
    { label: "Wage ceiling ₹25,000 from 17 Sep 2026; EPS on 8.33% of ₹25,000", ref: "PIB release 2314111 (Ministry of Labour, Sep 2026); Gazette notification dated 17 Sep 2026", status: "settled" },
    { label: "Contribution 12% each; employee on the lower of actual PF wages or the ceiling unless both agree to contribute on higher wages", ref: "EPF & MP Act 1952 s.6; EPF Scheme 1952 para 26A, 29; Code on Social Security 2020 (in force 21 Nov 2025)", status: "settled" },
    { label: "Universally paid allowances can count as basic wages for PF", ref: "Supreme Court, RPFC v. Vivekananda Vidyamandir (2019)", status: "settled" },
    { label: "Whether the Labour Codes' 50% wage rule changes PF wages", ref: "Code on Social Security 2020 s.2(88); Ministry FAQs (2026); commentators disagree", status: "unsettled" },
    { label: "EDLI 0.5% and admin 0.5% rates", ref: "EDLI Scheme 1976; EPFO admin charge notification (2018). Re-check against the latest EPFO circular after the ceiling change", status: "check" },
  ] satisfies RuleSource[],
};

/* ------------------------------------------------------------------------- ESI */

export const ESI = {
  /** Gross monthly wages at or below this are covered (overtime ignored for the test). */
  wageCeiling: 21_000,
  wageCeilingDisabled: 25_000,
  employeeRate: 0.0075,
  employerRate: 0.0325,
  /** Employees with average daily wage up to this pay no employee share; employer share still due. */
  exemptDailyWage: 176,
  coverageHeadcount: 10,
  sources: [
    { label: "Ceiling ₹21,000 (₹25,000 for persons with disability), re-notified under the Code on Social Security", ref: "S.O. 6339(E) and S.O. 6338(E) dated 20 Nov 2026, effective 21 Nov 2026", status: "settled" },
    { label: "Rates 0.75% employee, 3.25% employer", ref: "ESI (Central) Rules 1950 r.51 (rates cut from 1 Jul 2019); continued under the Code", status: "settled" },
    { label: "Contribution periods Apr–Sep and Oct–Mar: a covered employee stays covered to the end of the period after a raise", ref: "ESI Act 1948 s.2(9) proviso; ESIC guidance", status: "settled" },
  ] satisfies RuleSource[],
};

/* -------------------------------------------------------------------- gratuity */

export const GRATUITY = {
  /** Maximum gratuity payable and tax-exempt. */
  ceiling: 20_00_000,
  /** Continuous service needed, in years. Fixed-term employees: 1 year under the Code on Social Security. */
  minYears: 5,
  minYearsFixedTerm: 1,
  /** 15 days' wages for every completed year; a month has 26 working days. */
  daysPerYear: 15,
  monthDivisor: 26,
  /** Provision commonly shown in CTC: 15/26 of a month per year = 4.8077% of annual wages. */
  ctcProvisionRate: 15 / 26 / 12,
  coverageHeadcount: 10,
  sources: [
    { label: "15/26 × last drawn wages × completed years (more than 6 months counts as a year); ceiling ₹20 lakh", ref: "Payment of Gratuity Act 1972 s.4 (now Code on Social Security 2020 s.53); S.O. 1420(E) 29 Mar 2018", status: "settled" },
    { label: "Fixed-term employees eligible after 1 year; gratuity on the Codes' definition of wages from 21 Nov 2025", ref: "Code on Social Security 2020 s.53(1) proviso; Ministry of Labour FAQs (2026)", status: "settled" },
    { label: "Payable within 30 days of becoming due", ref: "Payment of Gratuity Act s.7(3); Code on Social Security s.56", status: "settled" },
  ] satisfies RuleSource[],
};

/* ----------------------------------------------------------------------- bonus */

export const BONUS = {
  /** Employees drawing salary up to this per month are eligible for statutory bonus. */
  eligibilityCeiling: 21_000,
  /** Bonus is calculated on salary capped at this, or the scheduled minimum wage if higher. */
  calculationCeiling: 7_000,
  minRate: 0.0833,
  maxRate: 0.2,
  coverageHeadcount: 20,
  sources: [
    { label: "Eligibility ₹21,000/month, calculation on ₹7,000 or minimum wage, 8.33%–20%, worked at least 30 days", ref: "Payment of Bonus Act 1965 s.2(13), s.8, s.10, s.12 (Amendment 2015); Code on Wages 2019 ch. IV", status: "settled" },
    { label: "New establishments: bonus not payable for the first 5 accounting years unless profit is made", ref: "Payment of Bonus Act s.16 / Code on Wages s.26 (check the Code's version for your year)", status: "check" },
  ] satisfies RuleSource[],
};

/* -------------------------------------------------------------- Labour Codes */

export const LABOUR_CODES = {
  inForceFrom: "2025-11-21",
  /** Exclusions from "wages" (HRA, conveyance, employer PF, overtime, commission, bonus...) above this share of total remuneration are added back. */
  wageExclusionCap: 0.5,
  /** Full and final wages due within this many working days of exit. */
  finalWagesWorkingDays: 2,
  sources: [
    { label: "Four Labour Codes in force from 21 Nov 2025; Central Rules notified 8 May 2026; State rules vary", ref: "Code on Wages 2019; IR Code 2020; Code on SS 2020; OSH Code 2020; G.S.R. 342(E)–345(E)", status: "settled" },
    { label: "Wages: if excluded items exceed 50% of total remuneration, the excess counts as wages", ref: "Code on Wages 2019 s.2(y) first proviso (same in Code on SS s.2(88))", status: "settled" },
    { label: "Whether 'special allowance' is wages or an exclusion; whether employer PF counts in total remuneration", ref: "Ministry FAQs vs commentators; no case law yet", status: "unsettled" },
    { label: "Final wages within 2 working days of resignation, removal, dismissal or retrenchment", ref: "Code on Wages 2019 s.17(2)", status: "settled" },
    { label: "Appointment letter to every employee", ref: "OSH Code 2020 s.6(1)(f)", status: "settled" },
  ] satisfies RuleSource[],
};

/* ---------------------------------------------------------------- income tax */

export type TaxRegime = "new" | "old";

export const INCOME_TAX = {
  taxYear: "2026-27",
  /** Income-tax Act 2025 applies to income of tax year 2026-27 onwards; FY 2025-26 stays under the 1961 Act. */
  actFrom: "2026-04-01",
  standardDeduction: { new: 75_000, old: 50_000 } as Record<TaxRegime, number>,
  /** [upper limit of slab, rate]; the last slab has Infinity. */
  slabs: {
    new: [
      [4_00_000, 0],
      [8_00_000, 0.05],
      [12_00_000, 0.1],
      [16_00_000, 0.15],
      [20_00_000, 0.2],
      [24_00_000, 0.25],
      [Infinity, 0.3],
    ],
    old: [
      [2_50_000, 0],
      [5_00_000, 0.05],
      [10_00_000, 0.2],
      [Infinity, 0.3],
    ],
  } as Record<TaxRegime, Array<[number, number]>>,
  /** Rebate (s.156 of the 2025 Act, earlier s.87A): full tax up to the cap when income is within the limit. */
  rebate: { new: { incomeLimit: 12_00_000, max: 60_000 }, old: { incomeLimit: 5_00_000, max: 12_500 } } as Record<
    TaxRegime,
    { incomeLimit: number; max: number }
  >,
  /** [income above, surcharge rate]. New regime surcharge stops at 25%. */
  surcharge: {
    new: [
      [2_00_00_000, 0.25],
      [1_00_00_000, 0.15],
      [50_00_000, 0.1],
    ],
    old: [
      [5_00_00_000, 0.37],
      [2_00_00_000, 0.25],
      [1_00_00_000, 0.15],
      [50_00_000, 0.1],
    ],
  } as Record<TaxRegime, Array<[number, number]>>,
  cess: 0.04,
  /** Employer contribution to NPS deductible up to this share of basic + DA. */
  employerNpsCap: { new: 0.14, old: 0.1 } as Record<TaxRegime, number>,
  /** Employer PF + NPS + superannuation above this per year is a taxable perquisite. */
  retirementContributionCap: 7_50_000,
  /** Cities where 50% of salary (not 40%) counts for HRA exemption from tax year 2026-27. */
  hraFiftyPercentCities: ["Delhi", "Mumbai", "Kolkata", "Chennai", "Bengaluru", "Hyderabad", "Pune", "Ahmedabad"],
  leaveEncashmentExemption: 25_00_000,
  forms: {
    tdsCertificate: "Form 130 (replaces Form 16 for tax deducted from 1 April 2026; Form 16 continues for FY 2025-26)",
    tdsCertificateDue: "15 June after the tax year",
    declaration: "Form 124 (replaces Form 12BB)",
    quarterlyReturn: "Form 138 (replaces Form 24Q)",
    salaryTdsSection: "s.392 of the Income-tax Act 2025 (earlier s.192 of the 1961 Act)",
  },
  sources: [
    { label: "Income-tax Act 2025 in force 1 Apr 2026; 'tax year' replaces previous year/assessment year", ref: "Income-tax Act 2025 s.1, s.3", status: "settled" },
    { label: "New-regime slabs, ₹75,000 standard deduction, rebate to ₹12 lakh; unchanged by Budget 2026", ref: "Finance Act 2025 and Finance Act 2026; Income-tax Act 2025 s.202, s.156", status: "settled" },
    { label: "TDS on salary s.392; Form 130/124/138", ref: "Income-tax Act 2025 s.392; Income-tax Rules 2026 (Taxmann analysis, Nov 2026)", status: "settled" },
    { label: "HRA 50% list adds Bengaluru, Hyderabad, Pune, Ahmedabad", ref: "Income-tax Rules 2026 (reported from the draft; confirm against the notified rule)", status: "check" },
    { label: "Surcharge slabs and the 25% new-regime cap", ref: "First Schedule / Finance Act 2026 rates as carried into the 2025 Act", status: "check" },
  ] satisfies RuleSource[],
};

/* ---------------------------------------------------------- professional tax */

/** Monthly slab: up to and including `upTo`, the monthly tax. */
type PtSlab = { upTo: number; tax: number };

export interface ProfessionalTaxState {
  state: string;
  /** "monthly" states deduct each month. "none" states levy no PT on salary. "manual" means enter the amount yourself. */
  mode: "monthly" | "none" | "manual";
  slabs?: PtSlab[];
  /** Different slabs for women (Maharashtra). */
  slabsWomen?: PtSlab[];
  /** February amount for the top slab, used to reach the ₹2,500 annual cap. */
  februaryTopSlab?: number;
  note?: string;
  source: string;
}

/** Article 276(2) of the Constitution caps profession tax at ₹2,500 a year. */
export const PT_ANNUAL_CAP = 2_500;

export const PROFESSIONAL_TAX: ProfessionalTaxState[] = [
  {
    state: "Karnataka",
    mode: "monthly",
    slabs: [{ upTo: 24_999, tax: 0 }, { upTo: Infinity, tax: 200 }],
    februaryTopSlab: 300,
    source: "Karnataka Tax on Professions, Trades, Callings and Employments (Amendment) Act 2025, from 1 Apr 2025",
  },
  {
    state: "Maharashtra",
    mode: "monthly",
    slabs: [{ upTo: 7_500, tax: 0 }, { upTo: 10_000, tax: 175 }, { upTo: Infinity, tax: 200 }],
    slabsWomen: [{ upTo: 25_000, tax: 0 }, { upTo: Infinity, tax: 200 }],
    februaryTopSlab: 300,
    source: "Maharashtra State Tax on Professions, Trades, Callings and Employments Act 1975, Schedule I entry 1",
  },
  {
    state: "Telangana",
    mode: "monthly",
    slabs: [{ upTo: 15_000, tax: 0 }, { upTo: 20_000, tax: 150 }, { upTo: Infinity, tax: 200 }],
    source: "Telangana Tax on Professions, Trades, Callings and Employments Act 1987, Schedule",
  },
  {
    state: "Andhra Pradesh",
    mode: "monthly",
    slabs: [{ upTo: 15_000, tax: 0 }, { upTo: 20_000, tax: 150 }, { upTo: Infinity, tax: 200 }],
    source: "Andhra Pradesh Tax on Professions, Trades, Callings and Employments Act 1987, Schedule",
  },
  {
    state: "West Bengal",
    mode: "monthly",
    slabs: [
      { upTo: 10_000, tax: 0 },
      { upTo: 15_000, tax: 110 },
      { upTo: 25_000, tax: 130 },
      { upTo: 40_000, tax: 150 },
      { upTo: Infinity, tax: 200 },
    ],
    source: "West Bengal State Tax on Professions, Trades, Callings and Employments Act 1979, Schedule",
  },
  {
    state: "Gujarat",
    mode: "monthly",
    slabs: [{ upTo: 11_999, tax: 0 }, { upTo: Infinity, tax: 200 }],
    source: "Gujarat State Tax on Professions, Trades, Callings and Employments Act 1976 (as amended 2023)",
  },
  {
    state: "Tamil Nadu",
    mode: "manual",
    note: "Tamil Nadu levies PT half-yearly through the local body (e.g. Greater Chennai Corporation), and rates differ by local body. Enter the half-yearly amount your local body notifies.",
    source: "Tamil Nadu Urban Local Bodies Act 1998 s.138–139; local body resolutions",
  },
  {
    state: "Kerala",
    mode: "manual",
    note: "Kerala levies PT half-yearly through the local body on half-yearly income. Enter the amount your panchayat or municipality notifies.",
    source: "Kerala Panchayat Raj / Municipality (Profession Tax) Rules",
  },
  ...["Delhi", "Haryana", "Uttar Pradesh", "Rajasthan", "Himachal Pradesh", "Uttarakhand", "Goa", "Chandigarh", "Jammu and Kashmir", "Ladakh", "Arunachal Pradesh"].map(
    (state): ProfessionalTaxState => ({ state, mode: "none", source: "No profession tax on salary is levied in this State/UT (verify for your local body)" }),
  ),
];

export function ptRules(state: string): ProfessionalTaxState {
  const s = state.trim().toLowerCase();
  return (
    PROFESSIONAL_TAX.find((p) => p.state.toLowerCase() === s) ?? {
      state: state || "Unknown",
      mode: "manual",
      note: "We have not loaded verified profession tax slabs for this State yet. Enter the monthly amount from the State's PT schedule.",
      source: "State profession tax Act",
    }
  );
}

/* --------------------------------------------------------- labour welfare fund */

export const LWF_NOTE =
  "Labour Welfare Fund is a small State levy (for example ₹12–₹75 a year from the employee, more from the employer) deducted half-yearly or yearly in States such as Karnataka, Maharashtra, Telangana, Tamil Nadu, Gujarat, Kerala and West Bengal. Amounts and months differ by State; add it as an 'other deduction' in the month it falls due.";

export const MIN_WAGE_NOTE =
  "Minimum wages are set by each State (and the Centre) by skill level and zone and revised twice a year for dearness allowance. No salary structure may pay less than the applicable minimum or floor wage under the Code on Wages, 2019. Check your State's current notification.";
