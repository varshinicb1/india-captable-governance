/**
 * MCA and FEMA filing packs, derived from the securities ledger.
 *
 * Each pack is what a CA/CS needs open next to the MCA V3 or RBI FIRMS form: the trigger, the due date,
 * prefilled values, the allottee/transferee table, the attachment checklist and the gaps to close before
 * filing. Nothing here files anything; packs are working drafts for professional review.
 *
 * Rules (as of 2026; review against current law before relying on them):
 * - PAS-3, return of allotment: within 15 days of a private placement (s.42(8), as substituted by the Companies (Amendment) Act, 2017; late filing penalised under s.42(9)); within 30 days of other
 *   allotments such as rights or bonus issues (s.39(4), Rule 12 of the Companies (Prospectus and Allotment of
 *   Securities) Rules, 2014). Packs assume a private placement, the usual case for a round, so they show the
 *   earlier date.
 * - MGT-14: special resolution for a private placement / preferential issue (s.42, s.62(1)(c)) filed within
 *   30 days of passing it (s.117).
 * - FC-GPR: issue of equity instruments to a person resident outside India, reported on FIRMS within 30 days of
 *   issue (Reg. 4(1), FEMA (Mode of Payment and Reporting of Non-Debt Instruments) Regulations, 2019).
 * - FC-TRS: transfer between a resident and a non-resident, within 60 days of receipt/remittance of
 *   consideration; filed by the resident party (Reg. 4(3)).
 * - SH-7: alteration of authorised capital, within 30 days of the resolution (s.64).
 * - FLA return: annual return on foreign liabilities and assets, by 15 July, for companies with FDI.
 */

import type { LedgerEvent, StakeholderProfile } from "@/lib/registers/registers";

export type PackForm = "PAS-3" | "MGT-14" | "FC-GPR" | "FC-TRS" | "SH-7" | "FLA";
export type PackStatus = "to_prepare" | "prepared" | "filed";
export type Urgency = "overdue" | "due_soon" | "upcoming" | "blocked" | "done";

export interface PackCheck {
  level: "error" | "warning" | "ok";
  text: string;
}

export interface FilingPack {
  key: string;
  form: PackForm;
  authority: "MCA" | "RBI";
  title: string;
  purpose: string;
  law: string;
  triggerDate: string | null;
  dueDate: string | null;
  dueRule: string;
  daysLeft: number | null;
  urgency: Urgency;
  status: PackStatus;
  srn: string | null;
  filedOn: string | null;
  fields: { label: string; value: string; missing?: boolean }[];
  table: { title: string; head: string[]; rows: (string | number)[][] } | null;
  attachments: { name: string; ready: boolean; note?: string }[];
  checks: PackCheck[];
  related: PackForm[];
}

export interface FilingCompany {
  name: string;
  cin: string;
  faceValueInr: number;
  authorisedShares: number;
  city: string;
  state: string;
}

export interface FilingInstrument {
  holder: string;
  holderType: string;
  kind: string;
  series: string;
  shares: number;
  conversionRatio: number;
}

export interface FilingStatusRow {
  packKey: string;
  status: string;
  srn: string | null;
  filedOn: string | null;
}

export interface FilingDraftRow {
  type: string;
  status: string;
}

const PAS3_KINDS = new Set(["equity", "ccps", "ccd", "isafe"]);
const FDI_KINDS = new Set(["equity", "ccps", "ccd"]);
const ALLOT_TYPES = new Set(["allotment", "opening_balance"]);
/** Allotments older than this are treated as historical: their filings predate the platform. */
const LOOKBACK_DAYS = 365;
const DUE_SOON_DAYS = 10;

const DAY = 86_400_000;
const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
export const addDays = (iso: string, days: number) => new Date(toMs(iso) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((toMs(to) - toMs(from)) / DAY);

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const money = (n: number) => `₹${inr.format(Math.round(n * 100) / 100)}`;
const num = (n: number) => inr.format(Math.round(n));
export const fmtDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const KIND_NAME: Record<string, string> = {
  equity: "Equity shares",
  ccps: "Compulsorily convertible preference shares",
  ccd: "Compulsorily convertible debentures",
  isafe: "Convertible instrument (iSAFE)",
};

function urgencyFor(daysLeft: number | null, status: PackStatus): Urgency {
  if (status === "filed") return "done";
  if (daysLeft === null) return "upcoming";
  if (daysLeft < 0) return "overdue";
  if (daysLeft <= DUE_SOON_DAYS) return "due_soon";
  return "upcoming";
}

function withStatus(
  base: Omit<FilingPack, "status" | "srn" | "filedOn" | "urgency" | "daysLeft">,
  statuses: Map<string, FilingStatusRow>,
  today: string,
): FilingPack {
  const s = statuses.get(base.key);
  const status = (s?.status as PackStatus) ?? "to_prepare";
  const daysLeft = base.dueDate ? daysBetween(today, base.dueDate) : null;
  let urgency = urgencyFor(daysLeft, status);
  if (base.checks.some((c) => c.level === "error") && status !== "filed" && base.form === "SH-7") urgency = "blocked";
  return { ...base, status, srn: s?.srn ?? null, filedOn: s?.filedOn ?? null, daysLeft, urgency };
}

export function buildFilingPacks(input: {
  company: FilingCompany;
  events: LedgerEvent[];
  instruments: FilingInstrument[];
  stakeholders: StakeholderProfile[];
  statuses?: FilingStatusRow[];
  drafts?: FilingDraftRow[];
  today?: string;
}): FilingPack[] {
  const today = input.today ?? new Date().toISOString().slice(0, 10);
  const { company } = input;
  const fv = company.faceValueInr || 0;
  const profiles = new Map(input.stakeholders.map((s) => [s.name, s]));
  const statuses = new Map((input.statuses ?? []).map((s) => [s.packKey, s]));
  const drafts = input.drafts ?? [];
  const reviewed = (type: string) => drafts.some((d) => d.type === type && d.status === "reviewed_by_human");
  const drafted = (type: string) => drafts.some((d) => d.type === type);
  const packs: FilingPack[] = [];
  const cinMissing = !company.cin || /pending/i.test(company.cin);

  const companyFields = [
    { label: "Company", value: company.name },
    { label: "CIN", value: cinMissing ? "Not on file" : company.cin, missing: cinMissing },
    { label: "Registered office", value: [company.city, company.state].filter((x) => x && x !== "—").join(", ") || "Not on file" },
  ];

  const issuedNow = input.instruments
    .filter((i) => i.kind === "equity" || i.kind === "ccps")
    .reduce((a, i) => a + i.shares, 0);
  const fdNow = input.instruments
    .filter((i) => ["equity", "ccps", "esop_grant", "esop_pool"].includes(i.kind))
    .reduce((a, i) => a + i.shares * (i.kind === "ccps" ? i.conversionRatio || 1 : 1), 0);

  // ---- Allotments: PAS-3 (+ MGT-14, FC-GPR) per allotment date ----
  const allotments = input.events.filter(
    (e) => ALLOT_TYPES.has(e.eventType) && PAS3_KINDS.has(e.kind) && daysBetween(e.eventDate, today) <= LOOKBACK_DAYS && e.eventDate <= today,
  );
  const byDate = new Map<string, LedgerEvent[]>();
  for (const e of allotments) byDate.set(e.eventDate, [...(byDate.get(e.eventDate) ?? []), e]);

  for (const [date, evs] of [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const due = addDays(date, 15);
    const totalQty = evs.reduce((a, e) => a + e.quantity, 0);
    const totalAmount = evs.reduce((a, e) => a + e.amountInr, 0);
    const classes = [...new Set(evs.map((e) => (e.kind === "equity" ? "Equity" : e.series)))];
    const shareEvents = evs.filter((e) => e.kind === "equity" || e.kind === "ccps");

    const checks: PackCheck[] = [];
    const missingKyc = evs
      .map((e) => ({ e, p: profiles.get(e.holder) }))
      .filter(({ p }) => !p?.pan || !p?.address);
    for (const { e, p } of missingKyc) {
      const gaps = [!p?.pan && "PAN", !p?.address && "address"].filter(Boolean).join(" and ");
      checks.push({ level: "warning", text: `${e.holder}: ${gaps} missing from the list of allottees` });
    }
    for (const e of shareEvents) {
      if (fv > 0 && e.pricePerUnit > 0 && e.pricePerUnit < fv) {
        checks.push({ level: "error", text: `${e.holder}: issue price ${money(e.pricePerUnit)} is below face value ${money(fv)} (s.53 bars issue at a discount)` });
      }
      if (e.pricePerUnit === 0 && e.amountInr === 0) {
        checks.push({ level: "warning", text: `${e.holder}: no issue price or consideration recorded` });
      }
    }
    if (company.authorisedShares > 0 && issuedNow > company.authorisedShares) {
      checks.push({ level: "error", text: `Issued shares (${num(issuedNow)}) exceed authorised capital (${num(company.authorisedShares)}). File SH-7 first.` });
    }
    if (checks.length === 0) checks.push({ level: "ok", text: "Allottee details complete and pricing at or above face value" });

    const nonResidents = evs.filter((e) => profiles.get(e.holder)?.residentStatus === "non_resident");
    const unknownResidency = evs.filter((e) => (profiles.get(e.holder)?.residentStatus ?? "unknown") === "unknown");

    packs.push(
      withStatus(
        {
          key: `PAS-3:${date}`,
          form: "PAS-3",
          authority: "MCA",
          title: `Return of allotment · ${fmtDate(date)}`,
          purpose: `${num(totalQty)} ${classes.join(", ")} allotted to ${evs.length} allottee${evs.length === 1 ? "" : "s"}`,
          law: "s.39(4) and s.42(8) of the Companies Act, 2013; Rule 12 and 14 of the Prospectus and Allotment Rules",
          triggerDate: date,
          dueDate: due,
          dueRule: "15 days from the date of allotment for a private placement (s.42(8)); 30 days for a rights or bonus issue (Rule 12(1))",
          fields: [
            ...companyFields,
            { label: "Date of allotment", value: fmtDate(date) },
            { label: "Securities allotted", value: classes.join(", ") },
            { label: "Number allotted", value: num(totalQty) },
            { label: "Nominal amount per share", value: money(fv) },
            {
              label: "Premium per share",
              value: shareEvents.length ? [...new Set(shareEvents.map((e) => money(Math.max(0, e.pricePerUnit - fv))))].join(" / ") : "—",
            },
            { label: "Total consideration", value: money(totalAmount) },
            { label: "Consideration", value: "Cash (confirm; non-cash needs a valuation report and contract)" },
            { label: "Type of issue", value: "Private placement / preferential allotment (confirm, or rights issue under s.62(1)(a))" },
          ],
          table: {
            title: "List of allottees",
            head: ["Name", "Address", "PAN", "Nationality / residency", "Class", "Number", "Nominal (₹)", "Premium per share (₹)", "Amount paid (₹)"],
            rows: evs.map((e) => {
              const p = profiles.get(e.holder);
              return [
                e.holder,
                p?.address ?? "MISSING",
                p?.pan ?? "MISSING",
                `${p?.nationality ?? "—"} · ${p?.residentStatus === "non_resident" ? "Non-resident" : p?.residentStatus === "resident" ? "Resident" : "Unknown"}`,
                e.kind === "equity" ? "Equity" : e.series,
                e.quantity,
                e.kind === "equity" || e.kind === "ccps" ? e.quantity * fv : 0,
                e.kind === "equity" || e.kind === "ccps" ? Math.max(0, e.pricePerUnit - fv) : 0,
                e.amountInr,
              ];
            }),
          },
          attachments: [
            { name: "List of allottees", ready: missingKyc.length === 0, note: missingKyc.length ? `${missingKyc.length} allottee(s) missing PAN/address` : "Generated from the register" },
            { name: "Certified copy of board resolution for allotment", ready: reviewed("board_resolution"), note: drafted("board_resolution") ? "Draft in Secretarial Drafts" : "Draft one in Secretarial Drafts" },
            { name: "Copy of special resolution (private placement / preferential)", ready: reviewed("shareholder_resolution"), note: "Also filed in MGT-14" },
            { name: "PAS-4 offer letter and PAS-5 record of private placement", ready: false },
            { name: "Valuation report by a registered valuer", ready: false, note: "Rule 13 for preferential allotment" },
            ...(nonResidents.length ? [{ name: "FIRC and KYC from the AD bank", ready: false, note: "Shared with FC-GPR" }] : []),
          ],
          checks,
          related: ["MGT-14", ...(nonResidents.length ? (["FC-GPR"] as PackForm[]) : [])],
        },
        statuses,
        today,
      ),
    );

    if (shareEvents.length > 0) {
      packs.push(
        withStatus(
          {
            key: `MGT-14:${date}`,
            form: "MGT-14",
            authority: "MCA",
            title: `Special resolution for the ${fmtDate(date)} issue`,
            purpose: "Filing of the special resolution approving the private placement / preferential issue",
            law: "s.117(3) read with s.42 and s.62(1)(c) of the Companies Act, 2013",
            triggerDate: date,
            dueDate: due,
            dueRule: "30 days from passing the resolution (assumed on or before the allotment date; move it earlier if the EGM was earlier)",
            fields: [
              ...companyFields,
              { label: "Resolution", value: "Special resolution under s.42 and s.62(1)(c)" },
              { label: "Linked allotment", value: `${fmtDate(date)} · ${num(shareEvents.reduce((a, e) => a + e.quantity, 0))} shares` },
              { label: "Date of passing", value: "Enter from the EGM minutes", missing: true },
            ],
            table: null,
            attachments: [
              { name: "Certified copy of the special resolution with explanatory statement (s.102)", ready: reviewed("shareholder_resolution"), note: drafted("shareholder_resolution") ? "Draft in Secretarial Drafts" : "Draft one in Secretarial Drafts" },
              { name: "Notice of the general meeting", ready: reviewed("board_notice") },
              { name: "Altered MoA / AoA, if amended", ready: false, note: "Only if the articles changed" },
            ],
            checks: [{ level: "warning", text: "Not needed if this was a rights issue to existing shareholders under s.62(1)(a)" }],
            related: ["PAS-3"],
          },
          statuses,
          today,
        ),
      );
    }

    const fdiEvents = nonResidents.filter((e) => FDI_KINDS.has(e.kind));
    if (fdiEvents.length > 0) {
      const foreignIssued = input.instruments
        .filter((i) => (i.kind === "equity" || i.kind === "ccps") && profiles.get(i.holder)?.residentStatus === "non_resident")
        .reduce((a, i) => a + i.shares * (i.kind === "ccps" ? i.conversionRatio || 1 : 1), 0);
      const issuedAsConverted = input.instruments
        .filter((i) => i.kind === "equity" || i.kind === "ccps")
        .reduce((a, i) => a + i.shares * (i.kind === "ccps" ? i.conversionRatio || 1 : 1), 0);
      const fdiChecks: PackCheck[] = [
        { level: "warning", text: "Issue price must be at least the fair value under an internationally accepted pricing method, certified by a CA, SEBI-registered merchant banker or practising cost accountant" },
      ];
      for (const e of fdiEvents) {
        const p = profiles.get(e.holder);
        if (!p?.nationality) fdiChecks.push({ level: "warning", text: `${e.holder}: country of the investor missing` });
        if (!p?.address) fdiChecks.push({ level: "warning", text: `${e.holder}: investor address missing` });
      }
      packs.push(
        withStatus(
          {
            key: `FC-GPR:${date}`,
            form: "FC-GPR",
            authority: "RBI",
            title: `FC-GPR for the ${fmtDate(date)} issue to non-residents`,
            purpose: `${num(fdiEvents.reduce((a, e) => a + e.quantity, 0))} instruments issued to ${fdiEvents.length} person(s) resident outside India`,
            law: "Reg. 4(1) of the FEMA (Mode of Payment and Reporting of Non-Debt Instruments) Regulations, 2019; FEMA (Non-debt Instruments) Rules, 2019",
            triggerDate: date,
            dueDate: due,
            dueRule: "30 days from the date of issue, on RBI FIRMS through the AD bank",
            fields: [
              ...companyFields,
              { label: "Date of issue", value: fmtDate(date) },
              { label: "Instruments", value: [...new Set(fdiEvents.map((e) => KIND_NAME[e.kind] ?? e.kind))].join(", ") },
              { label: "Foreign inflow", value: money(fdiEvents.reduce((a, e) => a + e.amountInr, 0)) },
              { label: "Post-issue foreign holding", value: issuedAsConverted ? `${((foreignIssued / issuedAsConverted) * 100).toFixed(2)}% of issued capital (as converted)` : "—" },
              { label: "NIC code / sector", value: "Enter from the Entity Master on FIRMS", missing: true },
              { label: "Route", value: "Automatic route (confirm sectoral cap and conditions)" },
            ],
            table: {
              title: "Foreign investors",
              head: ["Investor", "Country", "Instrument", "Number", "Issue price (₹)", "Amount (₹)"],
              rows: fdiEvents.map((e) => [e.holder, profiles.get(e.holder)?.nationality ?? "MISSING", e.kind === "equity" ? "Equity" : e.series, e.quantity, e.pricePerUnit, e.amountInr]),
            },
            attachments: [
              { name: "FIRC and KYC report from the AD bank", ready: false },
              { name: "Valuation certificate (fair value)", ready: false },
              { name: "Company Secretary's certificate of compliance", ready: false },
              { name: "Board resolution for the allotment", ready: reviewed("board_resolution") },
              { name: "Declaration by the authorised representative", ready: false },
            ],
            checks: fdiChecks,
            related: ["PAS-3", "FLA"],
          },
          statuses,
          today,
        ),
      );
    }

    if (unknownResidency.length > 0 && fdiEvents.length === 0) {
      const last = packs[packs.length - 1]!;
      last.checks.push({ level: "warning", text: `Residency unknown for ${unknownResidency.map((e) => e.holder).join(", ")}: confirm whether FC-GPR applies` });
    }
  }

  // ---- Transfers between residents and non-residents: FC-TRS ----
  const outs = input.events.filter((e) => e.eventType === "transfer_out" && daysBetween(e.eventDate, today) <= LOOKBACK_DAYS);
  for (const e of outs) {
    const from = profiles.get(e.holder)?.residentStatus ?? "unknown";
    const to = e.counterparty ? profiles.get(e.counterparty)?.residentStatus ?? "unknown" : "unknown";
    if (from === "unknown" || to === "unknown" || (from === "non_resident") === (to === "non_resident")) continue;
    const residentParty = from === "resident" ? e.holder : e.counterparty!;
    packs.push(
      withStatus(
        {
          key: `FC-TRS:${e.batchId ?? e.id}`,
          form: "FC-TRS",
          authority: "RBI",
          title: `FC-TRS · ${e.holder} → ${e.counterparty}`,
          purpose: `Transfer of ${num(e.quantity)} ${e.kind === "equity" ? "equity shares" : e.series} between a resident and a non-resident`,
          law: "Reg. 4(3) of the FEMA (Mode of Payment and Reporting of Non-Debt Instruments) Regulations, 2019",
          triggerDate: e.eventDate,
          dueDate: addDays(e.eventDate, 60),
          dueRule: "60 days from receipt or remittance of consideration (transfer date used until you enter it)",
          fields: [
            ...companyFields,
            { label: "Transferor", value: `${e.holder} (${from === "resident" ? "resident" : "non-resident"})` },
            { label: "Transferee", value: `${e.counterparty} (${to === "resident" ? "resident" : "non-resident"})` },
            { label: "Instruments", value: `${num(e.quantity)} ${e.kind === "equity" ? "equity shares" : e.series}` },
            { label: "Price per share", value: money(e.pricePerUnit) },
            { label: "Consideration", value: money(e.amountInr) },
            { label: "Filed by", value: `${residentParty} (the resident party)` },
            { label: "Stamp duty on SH-4 (0.015%)", value: money(Math.ceil(e.amountInr * 0.00015)) },
          ],
          table: null,
          attachments: [
            { name: "Executed SH-4 share transfer deed", ready: false },
            { name: "Consent letter / declaration of transferor and transferee", ready: false },
            { name: "Valuation certificate (pricing guidelines)", ready: false },
            { name: "FIRC and KYC from the AD bank", ready: false },
          ],
          checks: [
            e.pricePerUnit > 0
              ? { level: "warning", text: from === "resident" ? "Resident to non-resident: price must not be below fair value" : "Non-resident to resident: price must not exceed fair value" }
              : { level: "error", text: "No transfer price recorded" },
          ],
          related: [],
        },
        statuses,
        today,
      ),
    );
  }

  // ---- Authorised capital: SH-7 ----
  if (company.authorisedShares > 0 && (issuedNow > company.authorisedShares || fdNow > company.authorisedShares * 0.9)) {
    const shortBy = Math.max(issuedNow, fdNow) - company.authorisedShares;
    const suggested = Math.ceil((Math.max(issuedNow, fdNow) * 1.2) / 1_000_000) * 1_000_000;
    const over = issuedNow > company.authorisedShares;
    packs.push(
      withStatus(
        {
          key: `SH-7:${company.authorisedShares}`,
          form: "SH-7",
          authority: "MCA",
          title: over ? "Increase authorised capital before the next allotment" : "Authorised capital is nearly used up",
          purpose: over
            ? `Issued shares exceed authorised capital by ${num(issuedNow - company.authorisedShares)}`
            : `Fully diluted shares (${num(fdNow)}) are ${((fdNow / company.authorisedShares) * 100).toFixed(1)}% of authorised capital; CCPS conversion and ESOP exercise need headroom`,
          law: "s.61 and s.64 of the Companies Act, 2013",
          triggerDate: null,
          dueDate: null,
          dueRule: "30 days from the ordinary resolution altering the capital clause of the MoA",
          fields: [
            ...companyFields,
            { label: "Authorised shares today", value: num(company.authorisedShares) },
            { label: "Issued shares", value: num(issuedNow) },
            { label: "Fully diluted (incl. CCPS conversion, ESOP)", value: num(fdNow) },
            { label: "Shortfall", value: shortBy > 0 ? num(shortBy) : "None yet" },
            { label: "Suggested new authorised shares", value: `${num(suggested)} (₹${inr.format(suggested * fv)} at ₹${fv} each)` },
          ],
          table: null,
          attachments: [
            { name: "Ordinary resolution altering the capital clause", ready: false },
            { name: "Altered Memorandum of Association", ready: false },
            { name: "Stamp duty on the increase (state-specific)", ready: false, note: `${company.state || "State"} rates apply` },
          ],
          checks: over
            ? [{ level: "error", text: "Allotments beyond authorised capital are invalid until the increase is approved and filed" }]
            : [{ level: "warning", text: "Plan the increase alongside the next round's EGM" }],
          related: ["MGT-14"],
        },
        statuses,
        today,
      ),
    );
  }

  // ---- Annual FLA return for companies with foreign investment ----
  const hasFdi = input.instruments.some(
    (i) => FDI_KINDS.has(i.kind) && profiles.get(i.holder)?.residentStatus === "non_resident",
  );
  if (hasFdi) {
    const year = Number(today.slice(0, 4));
    const thisYearDue = `${year}-07-15`;
    const dueDate = today <= thisYearDue ? thisYearDue : `${year + 1}-07-15`;
    const fyEnd = Number(dueDate.slice(0, 4));
    const foreign = input.instruments.filter((i) => FDI_KINDS.has(i.kind) && profiles.get(i.holder)?.residentStatus === "non_resident");
    packs.push(
      withStatus(
        {
          key: `FLA:${fyEnd - 1}-${String(fyEnd).slice(2)}`,
          form: "FLA",
          authority: "RBI",
          title: `Annual return on foreign liabilities and assets · FY ${fyEnd - 1}-${String(fyEnd).slice(2)}`,
          purpose: "Annual FLA return for an Indian company that has received foreign direct investment",
          law: "FEMA, 1999; RBI Master Direction on reporting under FEMA",
          triggerDate: `${fyEnd}-03-31`,
          dueDate,
          dueRule: "By 15 July each year, on the RBI FLAIR portal",
          fields: [
            ...companyFields,
            { label: "Financial year", value: `${fyEnd - 1}-${String(fyEnd).slice(2)} (as on 31 March ${fyEnd})` },
            { label: "Foreign investors on record", value: String(new Set(foreign.map((f) => f.holder)).size) },
            { label: "Audited financials", value: "Use audited figures if adopted by 15 July, else provisional", missing: false },
          ],
          table: {
            title: "Foreign equity holdings",
            head: ["Investor", "Country", "Instrument", "Number"],
            rows: foreign.map((f) => [f.holder, profiles.get(f.holder)?.nationality ?? "—", f.kind === "equity" ? "Equity" : f.series, f.shares]),
          },
          attachments: [{ name: "Balance sheet extract (assets and liabilities in foreign currency)", ready: false }],
          checks: [{ level: "ok", text: "Holdings list generated from the register" }],
          related: ["FC-GPR"],
        },
        statuses,
        today,
      ),
    );
  }

  const order: Record<Urgency, number> = { blocked: 0, overdue: 1, due_soon: 2, upcoming: 3, done: 4 };
  return packs.sort(
    (a, b) => order[a.urgency] - order[b.urgency] || (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.form.localeCompare(b.form),
  );
}

/** Plain-text pack for download or email to the reviewer. */
export function renderPackText(pack: FilingPack, company: FilingCompany): string {
  const lines: string[] = [];
  lines.push(`# ${pack.form} — ${pack.title}`);
  lines.push(`${company.name} · ${company.cin}`);
  lines.push("");
  lines.push(`Purpose: ${pack.purpose}`);
  lines.push(`Law: ${pack.law}`);
  lines.push(`Due: ${pack.dueDate ? fmtDate(pack.dueDate) : "On the triggering resolution"} (${pack.dueRule})`);
  lines.push(`Status: ${pack.status.replace("_", " ")}${pack.srn ? ` · SRN ${pack.srn}` : ""}`);
  lines.push("");
  lines.push("## Form values");
  for (const f of pack.fields) lines.push(`- ${f.label}: ${f.value}${f.missing ? "  [TO COMPLETE]" : ""}`);
  if (pack.table) {
    lines.push("");
    lines.push(`## ${pack.table.title}`);
    lines.push(`| ${pack.table.head.join(" | ")} |`);
    lines.push(`|${pack.table.head.map(() => " --- ").join("|")}|`);
    for (const r of pack.table.rows) lines.push(`| ${r.map((c) => (typeof c === "number" ? inr.format(c) : c)).join(" | ")} |`);
  }
  lines.push("");
  lines.push("## Attachments");
  for (const a of pack.attachments) lines.push(`- [${a.ready ? "x" : " "}] ${a.name}${a.note ? ` (${a.note})` : ""}`);
  lines.push("");
  lines.push("## Checks before filing");
  for (const c of pack.checks) lines.push(`- ${c.level.toUpperCase()}: ${c.text}`);
  lines.push("");
  lines.push("Draft prepared from the company's securities ledger. It is not a filing; a qualified CS/CA must verify every value against source documents before submitting on MCA V3 or RBI FIRMS.");
  return lines.join("\n");
}

export function packTableCsv(pack: FilingPack): string | null {
  if (!pack.table) return null;
  const cell = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return [pack.table.head.map(cell).join(","), ...pack.table.rows.map((r) => r.map(cell).join(","))].join("\n");
}
