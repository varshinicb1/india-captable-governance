/**
 * India outputs, frozen before the move onto the jurisdiction engine.
 *
 * Moving India into src/jurisdictions/in must not change a single character of what Indian customers see:
 * cap tables, the statutory calendar, late fees, registers, filing packs, ESOP tax, share capital, payroll
 * documents and document templates. This file pins those outputs.
 *
 * - Code outputs use vitest snapshots (__snapshots__/india-snapshot.test.ts.snap). If one fails, the refactor
 *   changed India output: fix the code, don't update the snapshot. Update (`npx vitest run -u <this file>`)
 *   only for a deliberate legal change, and say so in the PR.
 * - Document templates are edited by people fixing their legal wording, so their baseline is stored with a hash
 *   of each template's source (__baseline__/templates.json). A template whose source changed is re-baselined by
 *   running with UPDATE_INDIA_BASELINE=1; a template whose source did NOT change must render exactly as before.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildCapTable } from "@/lib/domain/captable";
import type { Instrument } from "@/lib/domain/types";
import { statutoryDeadlines } from "@/lib/filings/statutory-calendar";
import { lateFee } from "@/lib/filings/late-fees";
import { buildRegisters, type LedgerEvent, type RegisterInstrument, type StakeholderProfile } from "@/lib/registers/registers";
import { buildFilingPacks, renderPackText, packTableCsv } from "@/lib/filings/packs";
import { exerciseTax } from "@/lib/domain/esop-tax";
import { shareCapital, issuances } from "@/lib/capital/capital";
import { DOC_TEMPLATES, computeIndianMonthlyPayroll } from "@/lib/ops/templates";
import { fmtInr, fmtInr2, fmtInrCompact, fmtNum } from "@/lib/format";
import { initialValues, buildTemplateContext } from "@/lib/templates/context";
import { lookup, parseTemplateFile, renderTemplate } from "@/lib/templates/engine";
import type { CompanyLetterhead } from "@/lib/ops/store";
import type { OrgMember } from "@/lib/org/types";
import pack from "./index";

// Some documents print today's date; pin the clock so the frozen output doesn't change at midnight.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-03T06:00:00Z"));
});
afterAll(() => vi.useRealTimers());

/* ---------------- fixtures: one realistic Indian start-up ---------------- */

const base: Omit<Instrument, "id" | "holder" | "holderType" | "kind" | "series" | "shares"> = {
  vestedShares: 0,
  investedInr: 0,
  conversionRatio: 1,
  liqMultiple: 1,
  participating: false,
  participationCapMultiple: 0,
  seniority: 1,
  strikeInr: 0,
  interestPct: 0,
  discountPct: 0,
  capInr: 0,
  paidToDateInr: 0,
  accruedYears: 0,
};
const instruments: Instrument[] = [
  { ...base, id: "i1", holder: "Asha Rao", holderType: "founder", kind: "equity", series: "Equity", shares: 4_000_000, investedInr: 40_000_000 / 1000 },
  { ...base, id: "i2", holder: "Vikram Iyer", holderType: "founder", kind: "equity", series: "Equity", shares: 3_000_000, investedInr: 30_000 },
  { ...base, id: "i3", holder: "Lotus Ventures", holderType: "investor", kind: "ccps", series: "Series A CCPS", shares: 1_200_000, investedInr: 120_000_000, liqMultiple: 1, participating: true, participationCapMultiple: 3 },
  { ...base, id: "i4", holder: "Peak Angels", holderType: "investor", kind: "ccd", series: "Bridge CCD", shares: 0, investedInr: 25_000_000, interestPct: 8, discountPct: 20, capInr: 600_000_000, accruedYears: 1.5 },
  { ...base, id: "i5", holder: "ESOP Pool", holderType: "pool", kind: "esop_pool", series: "ESOP 2024", shares: 600_000 },
  { ...base, id: "i6", holder: "Neha Iyer", holderType: "employee", kind: "esop_grant", series: "ESOP 2024", shares: 150_000, vestedShares: 50_000, strikeInr: 10 },
  { ...base, id: "i7", holder: "Seed SAFE LLP", holderType: "investor", kind: "isafe", series: "iSAFE 2025", shares: 0, investedInr: 10_000_000, discountPct: 15, capInr: 400_000_000 },
];

let n = 0;
const ev = (e: Partial<LedgerEvent> & Pick<LedgerEvent, "eventType" | "eventDate" | "holder" | "quantity">): LedgerEvent => ({
  id: `e${++n}`,
  instrumentId: null,
  kind: "equity",
  series: "Equity",
  counterparty: null,
  pricePerUnit: 10,
  amountInr: e.quantity * (e.pricePerUnit ?? 10),
  source: "manual",
  batchId: null,
  notes: null,
  createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, n)),
  ...e,
});
const events: LedgerEvent[] = [
  ev({ eventType: "opening_balance", eventDate: "2021-04-01", holder: "Asha Rao", quantity: 4_000_000 }),
  ev({ eventType: "opening_balance", eventDate: "2021-04-01", holder: "Vikram Iyer", quantity: 3_200_000 }),
  ev({ eventType: "transfer_out", eventDate: "2026-06-10", holder: "Vikram Iyer", counterparty: "Asha Rao", quantity: 200_000, pricePerUnit: 50 }),
  ev({ eventType: "transfer_in", eventDate: "2026-06-10", holder: "Asha Rao", counterparty: "Vikram Iyer", quantity: 200_000, pricePerUnit: 50 }),
  ev({ eventType: "allotment", eventDate: "2026-11-18", holder: "Lotus Ventures", kind: "ccps", series: "Series A CCPS", quantity: 1_000_000, pricePerUnit: 100 }),
  ev({ eventType: "allotment", eventDate: "2026-11-18", holder: "Local Angels", kind: "ccps", series: "Series A CCPS", quantity: 200_000, pricePerUnit: 100 }),
  ev({ eventType: "pool_created", eventDate: "2024-04-01", holder: "ESOP Pool", kind: "esop_pool", series: "ESOP 2024", quantity: 600_000, pricePerUnit: 0 }),
  ev({ eventType: "grant", eventDate: "2025-01-15", holder: "Neha Iyer", kind: "esop_grant", series: "ESOP 2024", quantity: 150_000, pricePerUnit: 10 }),
  ev({ eventType: "allotment", eventDate: "2026-10-01", holder: "Peak Angels", kind: "ccd", series: "Bridge CCD", quantity: 2_500, pricePerUnit: 10_000 }),
];
const profile = (name: string, o: Partial<StakeholderProfile> = {}): StakeholderProfile => ({
  name,
  holderType: "founder",
  category: "individual",
  email: null,
  pan: "ABCPR1234K",
  address: "Bengaluru",
  nationality: "India",
  residentStatus: "resident",
  fatherOrSpouseName: "S Rao",
  occupation: "Business",
  folio: null,
  ...o,
});
const stakeholders: StakeholderProfile[] = [
  profile("Asha Rao"),
  profile("Vikram Iyer"),
  profile("Lotus Ventures", { holderType: "investor", category: "body_corporate", residentStatus: "non_resident", nationality: "Singapore", pan: null }),
  profile("Local Angels", { holderType: "investor", category: "body_corporate", pan: "AAAFL1234Q" }),
  profile("Peak Angels", { holderType: "investor", category: "body_corporate" }),
  profile("Neha Iyer", { holderType: "employee" }),
];
const regInstruments: RegisterInstrument[] = instruments.map((i) => ({
  id: i.id,
  holder: i.holder,
  holderType: i.holderType,
  kind: i.kind,
  series: i.series,
  shares: i.shares,
  vestedShares: i.vestedShares ?? 0,
  investedInr: i.investedInr,
  strikeInr: i.strikeInr,
  interestPct: i.interestPct,
  discountPct: i.discountPct,
  capInr: i.capInr,
  conversionRatio: i.conversionRatio,
  issueDate: null,
}));
const company = { name: "Acme Robotics Private Limited", cin: "U72900KA2022PTC123456", faceValueInr: 10, authorisedShares: 10_000_000, city: "Bengaluru", state: "Karnataka" };

/* ---------------- code outputs ---------------- */

/**
 * Snapshot view of a value with every `key` property renamed to `ref`. Stable keys like "advance-tax-2026-9"
 * look like API keys to the secret scanner (gitleaks generic-api-key) when stored as `"key": "..."`.
 */
function snap(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(snap);
  if (v && typeof v === "object" && !(v instanceof Date)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k === "key" ? "ref" : k, snap(x)]));
  return v;
}

describe("India outputs are unchanged (code)", () => {
  it("cap table", () => {
    expect(snap(buildCapTable(instruments))).toMatchSnapshot();
  });

  it("statutory calendar, FY 2026-27, every entity type and option", () => {
    const out: Record<string, unknown> = {};
    for (const entity of ["private", "opc", "llp"] as const)
      for (const gst of [true, false])
        for (const small of [true, false])
          out[`${entity}|gst=${gst}|small=${small}`] = statutoryDeadlines("2026-04-01", "2027-03-31", { gst, payroll: gst, entity, small });
    expect(snap(out)).toMatchSnapshot();
  });

  it("the pack's recurring() returns exactly the old calendar", () => {
    for (const entity of ["private", "opc", "llp"] as const)
      for (const small of [true, false])
        expect(pack.filings.recurring("2026-04-01", "2027-03-31", { entityType: entity, indirectTax: true, payroll: false, small })).toEqual(
          statutoryDeadlines("2026-04-01", "2027-03-31", { gst: true, payroll: false, entity, small }),
        );
  });

  it("late fees", () => {
    const forms = ["MGT-7", "MGT-7A", "AOC-4", "PAS-3", "MGT-14", "SH-7", "ADT-1", "DIR-3 KYC", "DIR-12", "FC-GPR", "FC-TRS", "FLA", "INC-22", "UNKNOWN"];
    const out: Record<string, unknown> = {};
    for (const form of forms)
      for (const days of [0, 10, 25, 45, 75, 120, 200, 400, 1200])
        for (const repeatDefault of [false, true]) {
          const on = new Date(Date.parse("2026-01-01T00:00:00Z") + days * 86_400_000).toISOString().slice(0, 10);
          const input = { form, dueDate: "2026-01-01", on, nominalCapitalInr: 1_500_000, repeatDefault, amountInr: 12_000_000 };
          const r = lateFee(input);
          out[`${form}|${days}|${repeatDefault}`] = r;
          const viaPack = pack.filings.lateFee!({ form, dueDate: input.dueDate, on, nominalCapital: input.nominalCapitalInr, repeatDefault, amount: input.amountInr });
          expect(viaPack.amount).toBe(r.amountInr);
          expect(viaPack.basis).toBe(r.basis);
        }
    expect(snap(out)).toMatchSnapshot();
  });

  it("statutory registers", () => {
    expect(snap(buildRegisters({ company, events, instruments: regInstruments, stakeholders, asOf: "2026-12-03" }))).toMatchSnapshot();
  });

  it("filing packs and their text", () => {
    const packs = buildFilingPacks({ company, events, instruments: regInstruments, stakeholders, today: "2026-12-03" });
    expect(snap(packs)).toMatchSnapshot();
    expect(snap(packs.map((p) => renderPackText(p, company)))).toMatchSnapshot();
    expect(snap(packs.map((p) => packTableCsv(p)))).toMatchSnapshot();
  });

  it("ESOP exercise tax", () => {
    const cases = [
      { options: 10_000, strikeInr: 10, fmvInr: 150, exerciseDate: "2026-12-01", marginalRatePct: 31.2, eligibleStartup: false, valuationDate: "2026-09-01" },
      { options: 10_000, strikeInr: 10, fmvInr: 150, exerciseDate: "2026-12-01", marginalRatePct: 31.2, eligibleStartup: true, valuationDate: "2026-01-01", leavingDate: "2028-05-01" },
      { options: 5_000, strikeInr: 200, fmvInr: 150, exerciseDate: "2026-06-30", marginalRatePct: 20.8, eligibleStartup: true },
    ];
    for (const c of cases) {
      const r = exerciseTax(c);
      expect(snap(r)).toMatchSnapshot();
      const viaPack = pack.equityPlan.exerciseTax!({ options: c.options, strike: c.strikeInr, fmv: c.fmvInr, exerciseDate: c.exerciseDate, marginalRatePct: c.marginalRatePct, flags: { eligibleStartup: c.eligibleStartup }, valuationDate: c.valuationDate, leavingDate: c.leavingDate });
      expect([viaPack.tax, viaPack.withheldNow, viaPack.taxDueBy]).toEqual([r.taxInr, r.tdsNowInr, r.taxDueBy]);
    }
  });

  it("share capital and issuance checks", () => {
    const capEvents = events.map((e) => ({ id: e.id, eventType: e.eventType, eventDate: e.eventDate, kind: e.kind, series: e.series, holder: e.holder, counterparty: e.counterparty, quantity: e.quantity, pricePerUnit: e.pricePerUnit, amountInr: e.amountInr }));
    expect(snap(shareCapital({ faceValueInr: 10, authorisedShares: 10_000_000, latestValuationInr: 900_000_000 }, instruments))).toMatchSnapshot();
    expect(snap(issuances(capEvents, [], stakeholders.map((s) => ({ name: s.name, residentStatus: s.residentStatus })), "2026-12-03"))).toMatchSnapshot();
  });

  it("money formatting", () => {
    const values = [0, 7, 999.49, 1000, 99_999, 100_000, 1_234_567.891, 10_000_000, 2_50_00_00_000, -1_25_00_000];
    expect(snap(values.map((v) => [fmtInr(v), fmtInr2(v), fmtInrCompact(v), fmtNum(v)]))).toMatchSnapshot();
  });

  it("payroll maths", () => {
    expect(snap([300_000, 600_000, 1_200_000, 1_800_000, 4_500_000].map((ctc) => computeIndianMonthlyPayroll(ctc)))).toMatchSnapshot();
  });
});

/* ---------------- documents (hash-guarded baseline) ---------------- */

const baselineFile = path.join(__dirname, "__baseline__", "templates.json");
type Baseline = Record<string, { hash: string; text: string }>;
const update = process.env.UPDATE_INDIA_BASELINE === "1";
const baseline: Baseline = fs.existsSync(baselineFile) ? JSON.parse(fs.readFileSync(baselineFile, "utf8")) : {};
const next: Baseline = {};
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 16);

function check(id: string, source: string, text: string) {
  const hash = sha(source);
  next[id] = { hash, text };
  const old = baseline[id];
  if (update || !old || old.hash !== hash) return; // new or edited template: its wording changed on purpose
  expect(text, `${id} renders differently although its source is unchanged`).toBe(old.text);
}

const letterhead = {
  id: "acme",
  companyName: "Acme Robotics Private Limited",
  cin: "U72900KA2024PTC123456",
  gstin: "29ABCDE1234F1Z5",
  registeredAddress: "14th Main, HSR Layout, Bengaluru, Karnataka 560102, India",
  email: "legal@acme.in",
  phone: "+91 80 4000 0000",
  website: "https://acme.in",
  jurisdiction: "IN",
  currency: "INR",
  signatoryName: "Priya Sharma",
  signatoryTitle: "Director",
  design: undefined,
} as unknown as CompanyLetterhead;
const member = (over: Partial<OrgMember>): OrgMember => ({
  id: "m1", companyId: "acme", fullName: "Priya Sharma", designation: "Managing Director", role: "director",
  department: "", email: "", phone: "", din: "01234567", pan: "", address: "", reportsTo: null,
  isSignatory: true, signingScopes: ["all"], signingLimit: 0, signOrder: 1, appointedOn: "", updatedAt: "", ...over,
});
const org = [member({}), member({ id: "m2", fullName: "Arjun Mehta", designation: "CTO", din: "07654321", signOrder: 2, reportsTo: "m1" })];

describe("India outputs are unchanged (documents)", () => {
  const tDir = path.resolve(__dirname, "../../../public/doc-templates/t");
  const files = fs.readdirSync(tDir).filter((f) => f.endsWith(".md")).sort();
  const ctx = buildTemplateContext(letterhead, org, new Date("2026-12-03T06:00:00Z"));

  it.each(files)("template %s", (f) => {
    const raw = fs.readFileSync(path.join(tDir, f), "utf8");
    const t = parseTemplateFile(raw);
    const values = initialValues(t, ctx, (p) => lookup(ctx, p));
    for (const fl of t.fields)
      values[fl.key] ||= fl.type === "money" ? "250000" : fl.type === "number" || fl.type === "percent" ? "12" : fl.type === "date" ? "2026-12-04" : `Sample ${fl.label}`;
    check(`doc:${t.id}`, raw, renderTemplate(t.body, { ...ctx, ...values }).text);
  });

  it.each(DOC_TEMPLATES.map((d) => d.id))("ops document %s (offer letters, payslips, notices)", (id) => {
    const d = DOC_TEMPLATES.find((x) => x.id === id)!;
    const values: Record<string, string> = {};
    for (const fl of d.fields) values[fl.key] = /date|on$|from$|until$/i.test(fl.key) ? "04 December 2026" : fl.defaultValue || fl.placeholder || "x";
    check(`ops:${d.id}`, d.render.toString() + JSON.stringify(d.fields), d.render(letterhead, values));
  });

  it("writes the baseline when asked", () => {
    if (update || Object.keys(baseline).length === 0) {
      fs.mkdirSync(path.dirname(baselineFile), { recursive: true });
      fs.writeFileSync(baselineFile, `${JSON.stringify(next, null, 1)}\n`);
    }
    expect(Object.keys(next).length).toBeGreaterThan(60);
  });
});
