/**
 * Annual-filing helpers built from the registers and secretarial records:
 * - MGT-7 / MGT-7A annual return values (s.92, Rule 11 Management and Administration Rules)
 * - AOC-4 checklist and a board report outline (s.137, s.134(3))
 * - Copy-ready MCA V3 field sheets for DIR-12 and ADT-1
 *
 * Values come from data on file; anything missing is marked so the CS knows what to fill on the portal.
 * The MCA V3 forms change their layouts; field names here follow the 2024-26 web forms and are labelled as
 * the information asked for rather than exact field ids.
 */

import type { Registers } from "@/lib/registers/registers";
import { DESIGNATIONS, type G2Data, type G2Record } from "@/lib/registers/g2-schema";
import { isSmallCompany, profileOf } from "./secretarial";

export interface SheetField {
  label: string;
  value: string;
  missing?: boolean;
  note?: string;
}

export interface FieldSheet {
  key: string;
  form: string;
  title: string;
  basis: string;
  fields: SheetField[];
  table?: { head: string[]; rows: string[][] };
}

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const num = (n: number) => Math.round(n).toLocaleString("en-IN");
const f = (label: string, value: string | number | null | undefined, note?: string): SheetField =>
  value === null || value === undefined || value === "" ? { label, value: "", missing: true, note } : { label, value: String(value), note };

export interface AnnualInput {
  company: { name: string; cin: string; faceValueInr: number; authorisedShares: number; state?: string; city?: string };
  registers: Registers;
  records: G2Record[];
  /** Financial year start year, e.g. 2025 for FY 2025-26. */
  fyStart: number;
}

export function fyLabel(fyStart: number) {
  return `FY ${fyStart}-${String((fyStart + 1) % 100).padStart(2, "0")}`;
}

export function mgt7Sheet(input: AnnualInput): FieldSheet {
  const { company, registers, records, fyStart } = input;
  const profile = profileOf(records);
  const small = isSmallCompany(profile);
  const form = profile?.entity === "opc" || small ? "MGT-7A" : "MGT-7";
  const from = `${fyStart}-04-01`;
  const to = `${fyStart + 1}-03-31`;
  const members = registers.members.filter((m) => m.becameMemberOn <= to && (!m.ceasedOn || m.ceasedOn > to));
  const equity = members.reduce((s, m) => s + m.holdings.filter((h) => h.kind === "equity").reduce((a, h) => a + h.shares, 0), 0);
  const pref = members.reduce((s, m) => s + m.holdings.filter((h) => h.kind === "ccps").reduce((a, h) => a + h.shares, 0), 0);
  const total = equity + pref || 1;
  const bucket = (pred: (m: (typeof members)[number]) => boolean) => members.filter(pred).reduce((s, m) => s + m.totalShares, 0);
  const promoters = bucket((m) => m.holderType === "founder");
  const nr = bucket((m) => m.residentStatus === "non_resident");
  const bodies = bucket((m) => m.category === "body_corporate" && m.holderType !== "founder");
  const pct = (n: number) => `${num(n)} (${((n / total) * 100).toFixed(2)}%)`;
  const transfers = registers.transfers.filter((t) => t.date >= from && t.date <= to);
  const allotments = registers.allotments.filter((a) => a.date >= from && a.date <= to);
  const dirs = records.filter((r) => r.kind === "director") as Array<G2Record & { data: G2Data<"director"> }>;
  const onBoard = dirs.filter((d) => d.data.appointedOn <= to && (!d.data.ceasedOn || d.data.ceasedOn >= from));
  const charges = (records.filter((r) => r.kind === "charge") as Array<G2Record & { data: G2Data<"charge"> }>).filter(
    (c) => c.data.createdOn <= to && (!c.data.satisfiedOn || c.data.satisfiedOn > to),
  );
  return {
    key: `mgt7-${fyStart}`,
    form,
    title: `${form} annual return for ${fyLabel(fyStart)}`,
    basis: "s.92 and Rule 11, Companies (Management and Administration) Rules, 2014. Due within 60 days of the AGM.",
    fields: [
      f("CIN", company.cin),
      f("Company name", company.name),
      f("Financial year", `${from} to ${to}`),
      f("Small company / OPC", small === null ? null : small || profile?.entity === "opc" ? "Yes (file MGT-7A)" : "No (file MGT-7)", "Add paid-up capital and turnover in the profile"),
      f("Authorised capital", inr(company.authorisedShares * company.faceValueInr)),
      f("Issued and paid-up equity shares", num(equity)),
      f("Paid-up equity capital", inr(equity * company.faceValueInr)),
      f("Preference shares (CCPS)", pref ? num(pref) : "0"),
      f("Number of members at year end", members.length),
      f("Promoters' holding", pct(promoters)),
      f("Non-resident holding", pct(nr)),
      f("Bodies corporate (non-promoter)", pct(bodies)),
      f("Transfers during the year", transfers.length),
      f("Allotments during the year", allotments.length),
      f("Directors during the year", onBoard.length || null, "Add directors on the Secretarial desk"),
      f("Charges outstanding at year end", charges.length ? `${charges.length} (${inr(charges.reduce((s, c) => s + c.data.amountInr, 0))})` : "None recorded"),
      f("Date of last AGM", profile?.lastAgmOn ?? null, "Add it in the profile"),
      f("Number of board meetings", null, "From the minutes book"),
      f("Turnover", profile?.turnoverInr != null ? inr(profile.turnoverInr) : null),
      f("Net worth", profile?.netWorthInr != null ? inr(profile.netWorthInr) : null),
    ],
    table: {
      head: ["Director / KMP", "DIN", "Designation", "Appointed", "Ceased"],
      rows: onBoard.map((d) => [d.data.name, d.data.din ?? "", DESIGNATIONS[d.data.designation], d.data.appointedOn, d.data.ceasedOn ?? ""]),
    },
  };
}

export interface ChecklistItem {
  text: string;
  done: boolean | null;
  rule: string;
}

export function aoc4Checklist(input: AnnualInput): { items: ChecklistItem[]; boardReport: string[] } {
  const profile = profileOf(input.records);
  const csr = profile && ((profile.netWorthInr ?? 0) >= 5e9 || (profile.turnoverInr ?? 0) >= 1e10 || (profile.netProfitInr ?? 0) >= 5e7);
  const hasAuditor = input.records.some((r) => r.kind === "auditor");
  const hasRpt = input.records.some((r) => r.kind === "rpt");
  const items: ChecklistItem[] = [
    { text: "Financial statements approved by the board and signed (s.134(1))", done: null, rule: "s.134(1)" },
    { text: "Auditor's report, with CARO 2020 unless exempt", done: hasAuditor ? null : false, rule: "s.143; CARO 2020 para 1(2)" },
    { text: "Board's report with all s.134(3) items (outline below)", done: null, rule: "s.134(3), Rule 8 Accounts Rules" },
    { text: "AGM held and accounts adopted by 30 September", done: profile?.lastAgmOn ? profile.lastAgmOn >= `${input.fyStart + 1}-04-01` : null, rule: "s.96(1)" },
    { text: "AOC-2 for related-party contracts (if any)", done: hasRpt ? null : true, rule: "s.134(3)(h), Rule 8(2)" },
    { text: "AOC-1 for subsidiaries, associates or joint ventures (if any)", done: null, rule: "s.129(3)" },
    { text: "CSR annual action plan and CSR-2 after AOC-4", done: csr ? null : true, rule: "s.135; CSR Rules, Rule 12(1B)" },
    { text: "XBRL filing if paid-up ≥ ₹5 crore or turnover ≥ ₹100 crore", done: null, rule: "Companies (Filing of Documents and Forms in XBRL) Rules, 2015, Rule 3" },
    { text: "File AOC-4 within 30 days of the AGM (OPC: 180 days from year end)", done: null, rule: "s.137(1)" },
  ];
  const boardReport = [
    "Web link to the annual return (s.134(3)(a))",
    "Number of board meetings held (s.134(3)(b))",
    "Directors' responsibility statement (s.134(3)(c), s.134(5))",
    "Fraud reported by auditors, if any (s.134(3)(ca))",
    "Auditor's qualifications and the board's explanation (s.134(3)(f))",
    "Particulars of loans, guarantees and investments under s.186 (s.134(3)(g))",
    "Related-party contracts in AOC-2 (s.134(3)(h))",
    "State of affairs, and amounts carried to reserves (s.134(3)(i), (j))",
    "Dividend recommended (s.134(3)(k))",
    "Material changes after the year end (s.134(3)(l))",
    "Conservation of energy, technology absorption, foreign exchange (s.134(3)(m), Rule 8(3))",
    "Risk management policy (s.134(3)(n))",
    "CSR policy and spend, if applicable (s.134(3)(o))",
    "Changes in directors and KMP (Rule 8(5)(iii))",
    "Deposits accepted, if any (Rule 8(5)(v))",
    "Sexual harassment committee compliance (Rule 8(5)(x))",
    "Cost records under s.148, if applicable (Rule 8(5)(ix))",
  ];
  return { items, boardReport };
}

export function dir12Sheet(company: AnnualInput["company"], d: G2Record & { data: G2Data<"director"> }, event: "appointment" | "cessation"): FieldSheet {
  const p = d.data;
  return {
    key: `dir12-${event}-${d.id}`,
    form: "DIR-12",
    title: `DIR-12: ${event === "appointment" ? "appointment" : "cessation"} of ${p.name}`,
    basis: event === "appointment" ? "s.170(2), Rule 18: within 30 days" : "s.168(1), Rule 15: within 30 days",
    fields: [
      f("CIN", company.cin),
      f("Company name", company.name),
      f("DIN / PAN of the director", p.din, "8-digit DIN"),
      f("Name", p.name),
      f("Designation", DESIGNATIONS[p.designation]),
      f("Category", p.designation === "independent" ? "Independent" : p.designation === "nominee" ? "Nominee" : "Non-independent"),
      f(event === "appointment" ? "Date of appointment" : "Date of cessation", event === "appointment" ? p.appointedOn : p.ceasedOn),
      f("Email", p.email),
      f("Attachments", event === "appointment" ? "DIR-2 consent; board / members' resolution; DIR-8; MBP-1" : "Resignation letter or resolution; proof of dispatch"),
    ],
  };
}

export function adt1Sheet(company: AnnualInput["company"], a: G2Record & { data: G2Data<"auditor"> }): FieldSheet {
  const p = a.data;
  const from = Number(p.appointedOn.slice(0, 4));
  return {
    key: `adt1-${a.id}`,
    form: "ADT-1",
    title: `ADT-1: appointment of ${p.firm}`,
    basis: "s.139(1), Rule 4(2) Audit and Auditors Rules: within 15 days of the meeting",
    fields: [
      f("CIN", company.cin),
      f("Company name", company.name),
      f("Auditor firm", p.firm),
      f("Firm registration number", p.frn),
      f("Date of meeting", p.appointedOn),
      f("Period of appointment", `${fyLabel(from)} to ${fyLabel(from + (p.termYears ?? 5) - 1)} (${p.termYears ?? 5} years)`),
      f("Attachments", "Auditor's consent and eligibility certificate (s.139(1), s.141); board / members' resolution; intimation to the auditor"),
    ],
  };
}

export function fieldSheets(input: AnnualInput): FieldSheet[] {
  const sheets = [mgt7Sheet(input)];
  for (const r of input.records) {
    if (r.kind === "director") {
      const d = r as G2Record & { data: G2Data<"director"> };
      sheets.push(dir12Sheet(input.company, d, "appointment"));
      if (d.data.ceasedOn) sheets.push(dir12Sheet(input.company, d, "cessation"));
    }
    if (r.kind === "auditor") sheets.push(adt1Sheet(input.company, r as G2Record & { data: G2Data<"auditor"> }));
  }
  return sheets;
}

/** Register CSVs for the records-based registers (directors and KMP, charges, MBP-2, MBP-4, SH-3, SH-10). */
export function g2RegisterCsv(kind: G2Record["kind"], records: G2Record[], columns: { key: string; label: string }[], title: string): string {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : typeof v === "boolean" ? (v ? "Yes" : "No") : String(v);
    return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` : s;
  };
  const rows = records.filter((r) => r.kind === kind).map((r) => columns.map((c) => esc((r.data as Record<string, unknown>)[c.key])).join(","));
  return [esc(title), columns.map((c) => esc(c.label)).join(","), ...rows].join("\n");
}
