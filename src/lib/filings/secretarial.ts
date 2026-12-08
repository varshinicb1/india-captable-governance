/**
 * The India secretarial desk for one company: every event-driven and annual task that the registers and
 * secretarial records imply, each with its due date, the rule it comes from and the late fee if it is overdue;
 * plus checks (beneficial owners, FEMA pricing, FDI caps and Press Note 3, demat, CSR, DPIIT) and a health score.
 *
 * Pure: everything comes in as arguments, so it runs on the server or in the browser and is unit tested.
 * Outputs are working drafts for a CA/CS to review, not legal advice. Facts as of December 2026; each item cites
 * its source and says when something should be checked on the portal.
 */

import type { FilingPack } from "./packs";
import { lateFee, type LateFee } from "./late-fees";
import type { Registers } from "@/lib/registers/registers";
import { DESIGNATIONS, type G2Data, type G2Record } from "@/lib/registers/g2-schema";

export type TaskStatus = "overdue" | "due_soon" | "upcoming" | "done";

export interface DeskTask {
  key: string;
  form: string;
  title: string;
  dueDate: string;
  rule: string;
  status: TaskStatus;
  filedOn: string | null;
  fee: LateFee | null;
  /** Shown when the due date itself is an estimate. */
  caution?: string;
}

export type CheckLevel = "error" | "warning" | "info" | "ok";
export interface DeskCheck {
  key: string;
  area: "directors" | "ownership" | "fema" | "demat" | "csr" | "startup" | "registers" | "rpt" | "deposits";
  level: CheckLevel;
  title: string;
  detail: string;
  rule: string;
}

export interface Valuation {
  date: string;
  fmvPerShareInr: number;
  purpose: string;
}

export interface DeskInput {
  today: string;
  company: { name: string; cin: string; faceValueInr: number; authorisedShares: number };
  records: G2Record[];
  registers: Registers;
  valuations: Valuation[];
  packs: FilingPack[];
  /** calendar key -> extended due date */
  extensions?: Map<string, string>;
}

const DAY = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
export const addDays = (iso: string, d: number) => new Date(ms(iso) + d * DAY).toISOString().slice(0, 10);
const diff = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY);
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const fyStartYear = (date: string) => {
  const y = Number(date.slice(0, 4));
  return Number(date.slice(5, 7)) >= 4 ? y : y - 1;
};
const CRORE = 10_000_000;
/** Rule 9B compliance date for companies that weren't small at 31 March 2023 (extended by MCA on 12 Feb 2025). */
const DEMAT_DEADLINE = "2025-06-30";
const LAKH = 100_000;
const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const crore = (n: number) => (n >= CRORE ? `₹${(n / CRORE).toLocaleString("en-IN", { maximumFractionDigits: 2 })} crore` : rupees(n));

/** Land-border countries under Press Note 3 (2020): FDI from these needs government approval (NDI Rules, Rule 6(a)). */
export const LAND_BORDER = ["china", "pakistan", "bangladesh", "nepal", "myanmar", "bhutan", "afghanistan", "hong kong"];

function of<K extends G2Record["kind"]>(records: G2Record[], kind: K): Array<G2Record & { data: G2Data<K> }> {
  return records.filter((r) => r.kind === kind) as Array<G2Record & { data: G2Data<K> }>;
}

export function profileOf(records: G2Record[]): G2Data<"profile"> | null {
  return (of(records, "profile")[0]?.data as G2Data<"profile">) ?? null;
}

/** Next DIR-3 KYC due date under the three-year cycle (Rule 12A as amended by G.S.R. 943(E), from 31 Mar 2026). */
export function nextKycDue(lastFiled: string): string {
  // Filed in FY s-(s+1): the next filing falls by 30 June after the third financial year, i.e. 30 June of s+3.
  return iso(fyStartYear(lastFiled) + 3, 6, 30);
}

function status(due: string, filedOn: string | null, today: string): TaskStatus {
  if (filedOn) return "done";
  const left = diff(today, due);
  if (left < 0) return "overdue";
  if (left <= 15) return "due_soon";
  return "upcoming";
}

/** Small company test (s.2(85) with Rule 2(1)(t), limits from 1 Dec 2025): paid-up ≤ ₹10 crore and turnover ≤ ₹100 crore. */
export function isSmallCompany(p: G2Data<"profile"> | null): boolean | null {
  if (!p || p.entity === "llp") return null;
  // s.2(85) proviso: holding and subsidiary companies, s.8 companies and companies under a special Act are never small.
  if (p.notSmallByType) return false;
  if (p.paidUpInr == null || p.turnoverInr == null) return null;
  return p.paidUpInr <= 10 * CRORE && p.turnoverInr <= 100 * CRORE;
}

export function buildDesk(input: DeskInput) {
  const { today, records, registers } = input;
  const profile = profileOf(records);
  const authorisedCapital = input.company.authorisedShares * input.company.faceValueInr;
  const tasks: DeskTask[] = [];
  const checks: DeskCheck[] = [];
  const recentFrom = addDays(today, -365);

  const task = (t: Omit<DeskTask, "status" | "fee">, opts: { amountInr?: number } = {}) => {
    const due = input.extensions?.get(t.key) ?? t.dueDate;
    const st = status(due, t.filedOn, today);
    const fee =
      st === "overdue" || (t.filedOn && t.filedOn > due)
        ? lateFee({ form: t.form, dueDate: due, on: t.filedOn ?? today, nominalCapitalInr: authorisedCapital, amountInr: opts.amountInr })
        : null;
    tasks.push({ ...t, dueDate: due, status: st, fee });
  };

  // ---------- Directors and KMP ----------
  const directors = of(records, "director");
  for (const d of directors) {
    const p = d.data;
    const label = DESIGNATIONS[p.designation] ?? "Director";
    // Listed on the MCA register after the appointment date: the appointment (DIR-12 or SPICe+) is on record.
    const appointmentOnMca = Boolean(p.onMcaAsOf && p.onMcaAsOf >= p.appointedOn);
    if (p.appointedOn >= recentFrom && !appointmentOnMca) {
      task({
        key: `dir12-appoint-${d.id}`,
        form: "DIR-12",
        title: `DIR-12 for appointing ${p.name} as ${label.toLowerCase()}`,
        dueDate: addDays(p.appointedOn, 30),
        rule: "s.170(2) and Rule 18, Appointment and Qualification of Directors Rules: within 30 days of appointment",
        filedOn: p.dir12FiledOn && p.dir12FiledOn >= p.appointedOn ? p.dir12FiledOn : null,
      });
    }
    if (p.ceasedOn && p.ceasedOn >= recentFrom) {
      task({
        key: `dir12-cease-${d.id}`,
        form: "DIR-12",
        title: `DIR-12 for ${p.name} leaving the board`,
        dueDate: addDays(p.ceasedOn, 30),
        rule: "s.168(1) and Rule 15: within 30 days of the resignation or cessation",
        filedOn: p.dir12FiledOn && p.dir12FiledOn >= p.ceasedOn ? p.dir12FiledOn : null,
      });
    }
    const isDirector = !["ceo", "cfo", "cs"].includes(p.designation);
    if (p.ceasedOn || !isDirector) continue;
    if (!p.din) {
      checks.push({ key: `din-${d.id}`, area: "directors", level: "warning", title: `${p.name}: DIN missing`, detail: "Add the 8-digit DIN to track DIR-3 KYC and fill DIR-12 and MGT-7.", rule: "s.152(3), s.154" });
    }
    if (p.din) {
      if (!p.kycFiledOn) {
        checks.push({
          key: `kyc-unknown-${d.id}`,
          area: "directors",
          level: "warning",
          title: `${p.name}: last DIR-3 KYC date not recorded`,
          detail: "Record when DIR-3 KYC was last filed so the next three-year due date can be tracked. A missed KYC deactivates the DIN (₹5,000 to reactivate).",
          rule: "Rule 12A, Appointment and Qualification of Directors Rules",
        });
      } else {
        task({
          key: `dir3kyc-${d.id}-${nextKycDue(p.kycFiledOn).slice(0, 4)}`,
          form: "DIR-3 KYC",
          title: `DIR-3 KYC for ${p.name} (DIN ${p.din})`,
          dueDate: nextKycDue(p.kycFiledOn),
          rule: "Rule 12A as amended by G.S.R. 943(E) (31 Dec 2025): once every three financial years, by 30 June. Changes to mobile, email or address within 30 days.",
          filedOn: null,
          caution: "Cycle worked out from the last filing date; confirm the director's due year on the MCA portal.",
        });
      }
    }
    if (p.dscExpiry) {
      const left = diff(today, p.dscExpiry);
      if (left < 0) {
        checks.push({ key: `dsc-${d.id}`, area: "directors", level: "error", title: `${p.name}: DSC expired on ${p.dscExpiry}`, detail: "No MCA form can be signed with it. Renew through a certifying authority and re-register it on MCA V3.", rule: "IT Act 2000, s.35; MCA V3 DSC association" });
      } else if (left <= 30) {
        checks.push({ key: `dsc-${d.id}`, area: "directors", level: "warning", title: `${p.name}: DSC expires in ${left} days`, detail: `Expires ${p.dscExpiry}. Renew before any filing that needs this signatory.`, rule: "IT Act 2000, s.35" });
      }
    } else {
      checks.push({ key: `dsc-none-${d.id}`, area: "directors", level: "info", title: `${p.name}: DSC expiry not recorded`, detail: "Record the expiry date so filings aren't blocked at the last minute.", rule: "MCA V3 DSC association" });
    }
    const fyStart = iso(fyStartYear(today), 4, 1);
    const afterFirstMonth = diff(fyStart, today) > 45;
    if (afterFirstMonth && (!p.mbp1On || p.mbp1On < fyStart)) {
      checks.push({ key: `mbp1-${d.id}`, area: "directors", level: "warning", title: `${p.name}: MBP-1 not received this financial year`, detail: "Each director discloses their interests at the first board meeting of every financial year and when they change.", rule: "s.184(1), Rule 9(1) Meetings of Board Rules (Form MBP-1)" });
    }
    if (afterFirstMonth && (!p.dir8On || p.dir8On < fyStart)) {
      checks.push({ key: `dir8-${d.id}`, area: "directors", level: "info", title: `${p.name}: DIR-8 not received this financial year`, detail: "Directors confirm every year that they are not disqualified.", rule: "s.164(2), Rule 14(1) (Form DIR-8)" });
    }
  }
  const activeDirectors = directors.filter((d) => !d.data.ceasedOn && !["ceo", "cfo", "cs"].includes(d.data.designation));
  if (directors.length === 0) {
    checks.push({ key: "directors-empty", area: "directors", level: "warning", title: "No directors recorded", detail: "Add the board to track DIN, DIR-3 KYC, DSC expiry and DIR-12, and to fill MGT-7.", rule: "s.170 register of directors and KMP" });
  } else if (profile?.entity !== "llp" && activeDirectors.length < (profile?.entity === "opc" ? 1 : 2)) {
    checks.push({ key: "directors-min", area: "directors", level: "error", title: `Only ${activeDirectors.length} active director${activeDirectors.length === 1 ? "" : "s"}`, detail: "A private company needs at least two directors (one for an OPC).", rule: "s.149(1)(a)" });
  }

  // ---------- Charges ----------
  for (const c of of(records, "charge")) {
    const p = c.data;
    // A charge listed on MCA is registered (CHG-1 done); one MCA shows as satisfied has its CHG-4 on record.
    const onMca = Boolean(p.onMcaAsOf && p.onMcaAsOf >= p.createdOn);
    const satisfiedOnMca = Boolean(onMca && p.satisfiedOn && p.onMcaAsOf! >= p.satisfiedOn && p.mcaSatisfied);
    if (!onMca) task({ key: `chg1-${c.id}`, form: "CHG-1", title: `CHG-1 for the charge in favour of ${p.holder} (${crore(p.amountInr)})`, dueDate: addDays(p.createdOn, 30), rule: "s.77(1): within 30 days of creating the charge (further 60 days with condonation and ad valorem fee)", filedOn: p.chg1FiledOn });
    if (p.satisfiedOn && !satisfiedOnMca) task({ key: `chg4-${c.id}`, form: "CHG-4", title: `CHG-4 for satisfaction of the ${p.holder} charge`, dueDate: addDays(p.satisfiedOn, 30), rule: "s.82(1): within 30 days of repayment or satisfaction", filedOn: p.chg4FiledOn });
  }

  // ---------- Auditor ----------
  const auditors = of(records, "auditor").sort((a, b) => a.data.appointedOn.localeCompare(b.data.appointedOn));
  const auditor = auditors[auditors.length - 1];
  if (auditor) {
    const p = auditor.data;
    task({ key: `adt1-${auditor.id}`, form: "ADT-1", title: `ADT-1 for appointing ${p.firm}`, dueDate: addDays(p.appointedOn, 15), rule: "s.139(1) and Rule 4(2), Audit and Auditors Rules: within 15 days of the meeting", filedOn: p.adt1FiledOn });
    const termEndYear = Number(p.appointedOn.slice(0, 4)) + (p.termYears ?? 5);
    task({
      key: `auditor-term-${auditor.id}`,
      form: "AGM",
      title: `${p.firm}'s ${p.termYears ?? 5}-year term ends: reappoint or appoint an auditor at the ${termEndYear} AGM`,
      dueDate: iso(termEndYear, 9, 30),
      rule: "s.139(1): appointed from the conclusion of one AGM to the sixth AGM; rotation limits in s.139(2) apply above the Rule 5 thresholds",
      filedOn: null,
    });
  } else if (profile?.entity !== "llp") {
    checks.push({ key: "auditor-none", area: "registers", level: "info", title: "No statutory auditor recorded", detail: "Add the auditor to track the five-year term and ADT-1.", rule: "s.139" });
  }

  // ---------- Buyback (s.68) ----------
  for (const b of of(records, "buyback")) {
    const p = b.data;
    task({ key: `buyback-complete-${b.id}`, form: "Buyback", title: `Complete the buyback of ${p.shares.toLocaleString("en-IN")} shares`, dueDate: addDays(p.resolutionOn, 365), rule: "s.68(4): within one year of the resolution", filedOn: p.offerClosedOn });
    if (p.offerClosedOn) {
      task({ key: `buyback-extinguish-${b.id}`, form: "Buyback", title: "Extinguish and physically destroy the bought-back shares", dueDate: addDays(p.offerClosedOn, 7), rule: "s.68(7): within 7 days of the last date of completion", filedOn: p.extinguishedOn });
      task({ key: `sh11-${b.id}`, form: "SH-11", title: "SH-11 return of buyback", dueDate: addDays(p.offerClosedOn, 30), rule: "s.68(10) and Rule 17(13), Share Capital Rules: within 30 days of completion", filedOn: p.sh11FiledOn });
    }
    const paidUpShares = registers.members.filter((m) => !m.ceasedOn).reduce((s, m) => s + m.holdings.filter((h) => h.kind === "equity").reduce((a, h) => a + h.shares, 0), 0);
    if (paidUpShares > 0 && p.shares > 0.25 * paidUpShares) {
      checks.push({ key: `buyback-25-${b.id}`, area: "registers", level: "error", title: "Buyback above 25% of equity shares", detail: `${p.shares.toLocaleString("en-IN")} of ${paidUpShares.toLocaleString("en-IN")} equity shares. A buyback of equity in a year can't exceed 25% of paid-up equity.`, rule: "s.68(2)(c) proviso" });
    }
    if (p.resolutionType === "board") {
      checks.push({ key: `buyback-board-${b.id}`, area: "registers", level: "info", title: "Board-approved buyback", detail: "Only up to 10% of paid-up capital and free reserves, and only once in 12 months. Above that needs a special resolution.", rule: "s.68(2)(b) proviso" });
    }
  }

  // ---------- Sweat equity ----------
  for (const s of of(records, "sweat_equity")) {
    const p = s.data;
    task({ key: `mgt14-sweat-${s.id}`, form: "MGT-14", title: `MGT-14 for the sweat equity special resolution (${p.allottee})`, dueDate: addDays(p.specialResolutionOn, 30), rule: "s.117(1) and s.54(1)(a): within 30 days of the special resolution", filedOn: null, caution: "Mark it filed on the Filings tab once done; we don't track its SRN here yet." });
    if (p.allottedOn) {
      task({ key: `pas3-sweat-${s.id}`, form: "PAS-3", title: `PAS-3 for sweat equity allotted to ${p.allottee}`, dueDate: addDays(p.allottedOn, 30), rule: "s.39(4) and Rule 12, Prospectus and Allotment Rules: within 30 days of allotment", filedOn: null, caution: "Track the SRN with the allotment's pack on the Filings tab." });
      checks.push({ key: `sweat-lock-${s.id}`, area: "registers", level: "info", title: `${p.allottee}'s sweat equity is locked in until ${addDays(p.allottedOn, 3 * 365)}`, detail: "Sweat equity shares can't be transferred for three years from allotment.", rule: "Rule 8(5), Share Capital and Debentures Rules" });
    }
  }

  // ---------- Related-party contracts (s.188) ----------
  for (const r of of(records, "rpt")) {
    const p = r.data;
    if (!p.boardApprovalOn) {
      checks.push({ key: `rpt-board-${r.id}`, area: "rpt", level: p.armsLength && p.ordinaryCourse ? "info" : "error", title: `${p.party}: no board approval recorded`, detail: p.armsLength && p.ordinaryCourse ? "Arm's length and in the ordinary course: s.188 approval isn't needed, but record it in MBP-4 and disclose in the board report (AOC-2)." : "Contracts with related parties need a board resolution before they are entered into.", rule: "s.188(1), Rule 15(1), Meetings of Board Rules" });
    }
    if (!(p.armsLength && p.ordinaryCourse)) {
      const limit = rptMembersLimit(p, profile);
      if (limit.needed && !p.membersApprovalOn) {
        checks.push({ key: `rpt-members-${r.id}`, area: "rpt", level: "error", title: `${p.party}: members' ordinary resolution needed`, detail: limit.reason, rule: "s.188(1) first proviso, Rule 15(3)" });
      } else if (limit.needed === null) {
        checks.push({ key: `rpt-members-${r.id}`, area: "rpt", level: "warning", title: `${p.party}: can't test the members' approval limit`, detail: limit.reason, rule: "Rule 15(3)" });
      }
    }
  }

  // ---------- Deposits / DPT-3 ----------
  const byYear = new Map<string, Array<G2Record & { data: G2Data<"deposit"> }>>();
  for (const d of of(records, "deposit")) byYear.set(d.data.yearEnd, [...(byYear.get(d.data.yearEnd) ?? []), d]);
  for (const [yearEnd, rows] of byYear) {
    const y = Number(yearEnd.slice(0, 4)) + (Number(yearEnd.slice(5, 7)) >= 4 ? 1 : 0);
    const filed = rows.map((r) => r.data.dpt3FiledOn).find(Boolean) ?? null;
    const total = rows.reduce((s, r) => s + r.data.amountInr, 0);
    task({ key: `dpt3-${y}`, form: "DPT-3", title: `DPT-3 return of money not treated as deposits (${rupees(total)} outstanding at ${yearEnd})`, dueDate: iso(y, 6, 30), rule: "Rule 16A(3), Acceptance of Deposits Rules: by 30 June, for amounts outstanding on 31 March", filedOn: filed });
    for (const r of rows.filter((r) => r.data.exemptCategory === "deposit")) {
      checks.push({ key: `deposit-${r.id}`, area: "deposits", level: "error", title: `${r.data.lender}: recorded as a deposit`, detail: "A private company may accept deposits only from members and within the limits and conditions of s.73(2) and the Deposit Rules. Check before keeping it.", rule: "s.73, Rule 3 Acceptance of Deposits Rules" });
    }
  }

  // ---------- MSME-1 ----------
  const halves: Array<{ end: string; due: string; label: string; key: string }> = [];
  for (let y = Number(today.slice(0, 4)) - 1; y <= Number(today.slice(0, 4)); y++) {
    halves.push({ end: iso(y, 3, 31), due: iso(y, 4, 30), label: `Oct ${y - 1} to Mar ${y}`, key: `msme1-${y}-h2` });
    halves.push({ end: iso(y, 9, 30), due: iso(y, 10, 31), label: `Apr to Sep ${y}`, key: `msme1-${y}-h1` });
  }
  for (const h of halves) {
    const owed = of(records, "msme_due").filter((m) => {
      const overdueOn = addDays(m.data.invoiceDate, 45);
      return overdueOn <= h.end && (!m.data.paidOn || m.data.paidOn > overdueOn) && m.data.invoiceDate >= addDays(h.end, -183);
    });
    if (owed.length === 0 || h.due < addDays(today, -365)) continue;
    const filed = owed.map((m) => m.data.msme1FiledOn).filter((d): d is string => Boolean(d && d > h.end)).sort()[0] ?? null;
    task({ key: h.key, form: "MSME-1", title: `MSME-1 for ${h.label}: ${owed.length} bill${owed.length === 1 ? "" : "s"} unpaid over 45 days`, dueDate: h.due, rule: "MCA order under s.405 (22 Jan 2019) and MSMED Act s.15 (45-day limit)", filedOn: filed });
  }

  // ---------- Form DI ----------
  for (const d of of(records, "downstream")) {
    if (!profile?.focc) {
      checks.push({ key: `di-${d.id}`, area: "fema", level: "info", title: `${d.data.investee}: Form DI only if the company is foreign-owned or controlled`, detail: "Mark the company as FOCC in the profile if non-residents own or control it; then Form DI is due within 30 days.", rule: "Reg. 4(6), FEMA (Mode of Payment and Reporting of NDI) Regulations, 2019" });
      continue;
    }
    task({ key: `di-${d.id}`, form: "DI", title: `Form DI for the downstream investment in ${d.data.investee}`, dueDate: addDays(d.data.allottedOn, 30), rule: "Reg. 4(6), FEMA (Mode of Payment and Reporting of NDI) Regulations, 2019: within 30 days of allotment", filedOn: d.data.diFiledOn }, { amountInr: d.data.amountInr });
  }

  // ---------- Ownership: SBO, FDI, Press Note 3 ----------
  const current = registers.members.filter((m) => !m.ceasedOn && m.totalShares > 0);
  const totalShares = current.reduce((s, m) => s + m.totalShares, 0);
  for (const m of current) {
    const pct = totalShares > 0 ? (m.totalShares / totalShares) * 100 : 0;
    if (pct >= 10 && m.category === "body_corporate") {
      checks.push({
        key: `sbo-${m.folio || m.name}`,
        area: "ownership",
        level: "warning",
        title: `${m.name} holds ${pct.toFixed(1)}%: identify its significant beneficial owner`,
        detail: "A body corporate holding 10% or more means an individual behind it may be an SBO. Send notice in BEN-4, collect BEN-1, record it in BEN-3 and file BEN-2 within 30 days of receiving BEN-1. Holdings through SEBI-registered AIFs, mutual funds and similar vehicles are exempt.",
        rule: "s.90, Companies (Significant Beneficial Owners) Rules, 2018, Rules 2(1)(h), 2A, 4, 8",
      });
    }
    const nat = (m.nationality ?? "").toLowerCase();
    if (nat && LAND_BORDER.some((c) => nat.includes(c))) {
      checks.push({ key: `pn3-${m.name}`, area: "fema", level: "error", title: `${m.name} (${m.nationality}): Press Note 3 applies`, detail: "Investment from an entity of, or a beneficial owner in, a country sharing a land border with India needs government approval, in every sector.", rule: "Press Note 3 (2020); NDI Rules, Rule 6(a) proviso" });
    }
  }
  const foreignShares = current.filter((m) => m.residentStatus === "non_resident").reduce((s, m) => s + m.totalShares, 0);
  const foreignPct = totalShares > 0 ? (foreignShares / totalShares) * 100 : 0;
  if (foreignShares > 0) {
    if (profile?.sectoralCapPct != null && foreignPct > profile.sectoralCapPct) {
      checks.push({ key: "fdi-cap", area: "fema", level: "error", title: `Foreign holding ${foreignPct.toFixed(1)}% is above the ${profile.sectoralCapPct}% sectoral cap`, detail: "Issue or transfer beyond the cap breaches FEMA. Check the FDI Policy for the sector.", rule: "NDI Rules, Schedule I and the Consolidated FDI Policy" });
    } else if (profile?.sectoralCapPct == null) {
      checks.push({ key: "fdi-cap", area: "fema", level: "info", title: `Foreign holding is ${foreignPct.toFixed(1)}%`, detail: "Set the sector's FDI cap in the profile to check it automatically.", rule: "NDI Rules, Schedule I" });
    }
    if (profile?.governmentRoute) {
      checks.push({ key: "fdi-route", area: "fema", level: "warning", title: "Sector is under the government approval route", detail: "Keep the approval letter with each foreign allotment or transfer.", rule: "NDI Rules, Rule 6(a)" });
    }
    if (foreignPct > 50 && !profile?.focc) {
      checks.push({ key: "focc", area: "fema", level: "warning", title: "Non-residents hold over half the shares", detail: "The company may be foreign-owned (FOCC): its own investments in Indian companies then count as indirect foreign investment and need Form DI.", rule: "NDI Rules, Rule 23" });
    }
  }

  // ---------- FEMA pricing on allotments and transfers (last 12 months) ----------
  const valuations = [...input.valuations].sort((a, b) => a.date.localeCompare(b.date));
  const residency = new Map(registers.members.map((m) => [m.name, m.residentStatus]));
  const priced = [
    ...registers.allotments.filter((a) => a.residentStatus === "non_resident" && a.date >= recentFrom && a.pricePerUnit > 0 && (a.kind === "equity" || a.kind === "ccps")).map((a) => ({ date: a.date, who: a.allottee, price: a.pricePerUnit, side: "issue" as const })),
    ...registers.transfers
      .filter((t) => t.date >= recentFrom && t.pricePerUnit > 0 && t.crossBorder)
      .map((t) => ({ date: t.date, who: `${t.transferor} → ${t.transferee}`, price: t.pricePerUnit, side: residency.get(t.transferee) === "non_resident" ? ("to_nr" as const) : ("to_r" as const) })),
  ];
  for (const e of priced) {
    const v = [...valuations].reverse().find((x) => x.date <= e.date);
    const key = `fema-price-${e.date}-${e.who}`;
    if (!v) {
      checks.push({ key, area: "fema", level: "warning", title: `${e.who} on ${e.date}: no valuation on file`, detail: "A transaction with a non-resident needs a fair value certificate (CA, SEBI merchant banker or cost accountant). Add it on the Capital page.", rule: "NDI Rules, Rule 21" });
      continue;
    }
    const age = diff(v.date, e.date);
    if (age > 90) {
      checks.push({ key: `${key}-age`, area: "fema", level: "warning", title: `${e.who} on ${e.date}: valuation is ${age} days old`, detail: "Use a valuation dated within 90 days of the issue or transfer; RBI and AD banks routinely ask for this.", rule: "NDI Rules, Rule 21; AD bank practice" });
    }
    const below = e.side !== "to_r" && e.price + 1e-9 < v.fmvPerShareInr;
    const above = e.side === "to_r" && e.price > v.fmvPerShareInr + 1e-9;
    if (below || above) {
      checks.push({
        key,
        area: "fema",
        level: "error",
        title: `${e.who} on ${e.date}: price ${rupees(e.price)} is ${below ? "below" : "above"} fair value ${rupees(v.fmvPerShareInr)}`,
        detail: below ? "Shares can't be issued or transferred to a non-resident below fair value." : "A non-resident can't sell to a resident above fair value.",
        rule: "NDI Rules, Rule 21(2)",
      });
    }
  }

  // ---------- Demat (Rule 9B) ----------
  const small = isSmallCompany(profile);
  if (profile && profile.entity === "private") {
    if (small === false) {
      if (!profile.isin) {
        checks.push({ key: "demat", area: "demat", level: "error", title: "Shares must be in demat form", detail: "Private companies that are not small companies must issue securities only in demat form, get an ISIN for every class and have holders dematerialise before any transfer or new allotment.", rule: "s.29(1A), Rule 9B Prospectus and Allotment Rules (G.S.R. 802(E), 27 Oct 2023)" });
        // Rule 9B(5)(a): a holder must dematerialise before transferring, from the compliance date (30 June 2025 after the
        // MCA's 12 Feb 2025 extension). Recording the transfer is allowed (the register must show what happened), so warn.
        const physical = registers.transfers.filter((t) => t.date > DEMAT_DEADLINE);
        if (physical.length > 0) {
          const first = physical[0]!;
          checks.push({
            key: "demat-transfers",
            area: "demat",
            level: "error",
            title: `${physical.length} share ${physical.length === 1 ? "transfer" : "transfers"} recorded in physical form after 30 June 2025`,
            detail: `For example ${first.transferor} to ${first.transferee} on ${first.date}. Holders in a company that isn't small must dematerialise shares before transferring them. Check with your company secretary.`,
            rule: "Rule 9B(5)(a), Prospectus and Allotment Rules; deadline extended to 30 June 2025",
          });
        }
      } else {
        const lastHalfEnd = Number(today.slice(5, 7)) >= 10 ? iso(Number(today.slice(0, 4)), 9, 30) : Number(today.slice(5, 7)) >= 4 ? iso(Number(today.slice(0, 4)), 3, 31) : iso(Number(today.slice(0, 4)) - 1, 9, 30);
        task({ key: `pas6-${lastHalfEnd}`, form: "PAS-6", title: `PAS-6 reconciliation of share capital audit for the half-year to ${lastHalfEnd}`, dueDate: addDays(lastHalfEnd, 60), rule: "Rule 9B(8): within 60 days of the end of each half-year", filedOn: profile.lastPasSixFiledOn && profile.lastPasSixFiledOn > lastHalfEnd ? profile.lastPasSixFiledOn : null });
        checks.push({ key: "demat", area: "demat", level: "ok", title: `Demat: ISIN ${profile.isin}`, detail: profile.rta ? `RTA: ${profile.rta}` : "Add the RTA's name in the profile.", rule: "Rule 9B" });
      }
    } else if (small === true) {
      checks.push({ key: "demat", area: "demat", level: "ok", title: "Small company: demat not compulsory yet", detail: "Rule 9B applies once paid-up capital goes over ₹10 crore or turnover over ₹100 crore; then there are 18 months from that year end.", rule: "s.2(85) with limits from 1 Dec 2025; Rule 9B(2)" });
    } else {
      checks.push({ key: "demat", area: "demat", level: "info", title: "Demat applicability unknown", detail: "Add paid-up capital and turnover in the profile to test the small company limits (₹10 crore and ₹100 crore).", rule: "s.2(85), Rule 9B" });
    }
  }

  // ---------- CSR (s.135) ----------
  if (profile && profile.entity !== "llp" && (profile.netWorthInr != null || profile.turnoverInr != null || profile.netProfitInr != null)) {
    const applies = (profile.netWorthInr ?? 0) >= 500 * CRORE || (profile.turnoverInr ?? 0) >= 1000 * CRORE || (profile.netProfitInr ?? 0) >= 5 * CRORE;
    if (applies) {
      const spend = profile.avgNetProfitThreeYearsInr != null ? Math.max(0, 0.02 * profile.avgNetProfitThreeYearsInr) : null;
      checks.push({
        key: "csr",
        area: "csr",
        level: "warning",
        title: "CSR applies",
        detail: `${spend != null ? `Spend at least ${rupees(spend)} (2% of average net profit of the last three years). ` : "Add the three-year average net profit to compute the 2% spend. "}${spend != null && spend <= 50 * LAKH ? "Up to ₹50 lakh the board can do the committee's work. " : "Constitute a CSR committee. "}File CSR-2 after AOC-4.`,
        rule: "s.135(1), (5), (9); CSR Policy Rules, 2014, Rule 12(1B) (CSR-2)",
      });
    } else {
      checks.push({ key: "csr", area: "csr", level: "ok", title: "CSR doesn't apply", detail: "Below ₹500 crore net worth, ₹1,000 crore turnover and ₹5 crore net profit in the preceding year.", rule: "s.135(1)" });
    }
  }

  // ---------- Startup India / 80-IAC ----------
  if (profile?.dpiitDate || profile?.dpiitNumber) {
    const years = profile.deepTech ? 20 : 10;
    const limit = profile.deepTech ? 300 : 200;
    if (profile.incorporatedOn) {
      const until = iso(Number(profile.incorporatedOn.slice(0, 4)) + years, Number(profile.incorporatedOn.slice(5, 7)), Number(profile.incorporatedOn.slice(8, 10)));
      checks.push({ key: "dpiit-age", area: "startup", level: until < today ? "warning" : "ok", title: until < today ? `Startup status ended on ${until}` : `Startup status runs until ${until}`, detail: `DPIIT recognition lasts ${years} years from incorporation while turnover stays at or below ₹${limit} crore in every year.`, rule: "DPIIT startup notification (revised Feb 2026)" });
    }
    if (profile.turnoverInr != null && profile.turnoverInr > limit * CRORE) {
      checks.push({ key: "dpiit-turnover", area: "startup", level: "warning", title: `Turnover above ₹${limit} crore`, detail: "The company stops being a startup for DPIIT purposes from that year.", rule: "DPIIT startup notification (revised Feb 2026)" });
    }
    checks.push({ key: "80iac", area: "startup", level: profile.iac80Certified ? "ok" : "info", title: profile.iac80Certified ? "80-IAC certificate on file" : "No 80-IAC tax holiday certificate", detail: "Eligible startups incorporated before 1 April 2030 can claim 100% of profits for any 3 consecutive years out of the first 10, once the Inter-Ministerial Board certifies them. The same benefit continues under the Income-tax Act, 2025.", rule: "s.80-IAC, Income-tax Act 1961 (and its successor provision in the 2025 Act)" });
  }

  // ---------- Register gaps ----------
  const gaps = registers.gaps.length;
  if (gaps > 0) {
    checks.push({ key: "register-gaps", area: "registers", level: "warning", title: `${gaps} member${gaps === 1 ? "" : "s"} missing register details`, detail: "PAN, address or other MGT-1 fields are missing. Fill them on the Registers tab.", rule: "s.88, Rule 3 Management and Administration Rules" });
  }

  // ---------- Packs from the ledger (PAS-3, MGT-14, FC-GPR, ...) ----------
  for (const p of input.packs) {
    if (!p.dueDate) continue;
    task({ key: `pack-${p.key}`, form: p.form, title: p.title, dueDate: p.dueDate, rule: p.dueRule, filedOn: p.status === "filed" ? (p.filedOn ?? p.dueDate) : null });
  }

  tasks.sort((a, b) => order(a.status) - order(b.status) || a.dueDate.localeCompare(b.dueDate));
  const score = healthScore(tasks, checks);
  return { tasks, checks, score, profile, smallCompany: small, foreignPct, directors: directors.map((d) => ({ id: d.id, ...d.data })) };
}

const order = (s: TaskStatus) => ({ overdue: 0, due_soon: 1, upcoming: 2, done: 3 })[s];

/** Members' approval limits for related-party contracts, Rule 15(3) of the Meetings of Board Rules. */
export function rptMembersLimit(p: G2Data<"rpt">, profile: G2Data<"profile"> | null): { needed: boolean | null; reason: string } {
  const turnover = profile?.turnoverInr ?? null;
  const netWorth = profile?.netWorthInr ?? null;
  const pctOf = (base: number | null, pct: number, label: string) =>
    base == null
      ? { needed: null, reason: `Add last year's ${label} in the profile to test the ${pct}% limit.` }
      : { needed: p.valueInr >= (pct / 100) * base, reason: `${rupees(p.valueInr)} against ${pct}% of ${label} (${rupees((pct / 100) * base)}).` };
  switch (p.nature) {
    case "sale_goods":
    case "purchase_goods":
    case "services":
    case "agency":
    case "lease":
      return pctOf(turnover, 10, "turnover");
    case "property":
      return pctOf(netWorth, 10, "net worth");
    case "underwriting":
      return pctOf(netWorth, 1, "net worth");
    case "appointment":
      return { needed: p.valueInr > 250_000, reason: `Monthly remuneration ${rupees(p.valueInr)} against the ₹2,50,000 limit.` };
    default:
      return { needed: null, reason: "Check this contract against the Rule 15(3) limits." };
  }
}

export interface HealthScore {
  score: number;
  grade: "A" | "B" | "C" | "D";
  parts: { label: string; points: number }[];
}

/** 100 minus weighted deductions; caps per area keep one noisy area from hiding the rest. */
export function healthScore(tasks: DeskTask[], checks: DeskCheck[]): HealthScore {
  const parts: { label: string; points: number }[] = [];
  const overdue = tasks.filter((t) => t.status === "overdue");
  const costly = overdue.filter((t) => (t.fee?.amountInr ?? 0) >= 10_000).length;
  if (overdue.length) parts.push({ label: `${overdue.length} overdue filing${overdue.length === 1 ? "" : "s"}`, points: -Math.min(45, overdue.length * 8 + costly * 4) });
  const soon = tasks.filter((t) => t.status === "due_soon").length;
  if (soon) parts.push({ label: `${soon} due within 15 days`, points: -Math.min(10, soon * 2) });
  const errors = checks.filter((c) => c.level === "error").length;
  if (errors) parts.push({ label: `${errors} serious issue${errors === 1 ? "" : "s"}`, points: -Math.min(30, errors * 8) });
  const warnings = checks.filter((c) => c.level === "warning").length;
  if (warnings) parts.push({ label: `${warnings} warning${warnings === 1 ? "" : "s"}`, points: -Math.min(15, warnings * 2) });
  const score = Math.max(0, 100 + parts.reduce((s, p) => s + p.points, 0));
  const grade = score >= 85 ? "A" : score >= 70 ? "B" : score >= 50 ? "C" : "D";
  return { score, grade, parts };
}

/** Total estimated late fees across overdue tasks (computable ones only). */
export function totalLateFees(tasks: DeskTask[]): { amountInr: number; unknown: number } {
  let amountInr = 0;
  let unknown = 0;
  for (const t of tasks) {
    if (t.status !== "overdue" || !t.fee) continue;
    if (t.fee.amountInr == null) unknown++;
    else amountInr += t.fee.amountInr;
  }
  return { amountInr, unknown };
}
