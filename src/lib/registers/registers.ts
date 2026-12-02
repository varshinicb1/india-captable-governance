/**
 * Statutory registers derived from the securities ledger. Pure functions, so the same code renders the registers
 * in the browser, exports them, and is unit tested.
 *
 * - Register of members (Form MGT-1, Rule 3 of the Companies (Management and Administration) Rules, 2014)
 * - Register of debenture holders and other security holders (Form MGT-2) for CCDs and convertible notes
 * - Register of employee stock options (Form SH-6, Rule 12(10) of the Companies (Share Capital and Debentures) Rules)
 * - Register of allotments and register of transfers (working registers the CS keeps alongside MGT-1)
 *
 * These are drafts built from the data on file. A company secretary reviews them before they are signed.
 */

export interface LedgerEvent {
  id: string;
  instrumentId: string | null;
  eventType: string;
  eventDate: string;
  kind: string;
  series: string;
  holder: string;
  counterparty: string | null;
  quantity: number;
  pricePerUnit: number;
  amountInr: number;
  source: string;
  batchId: string | null;
  notes: string | null;
  createdAt: string | Date;
}

export interface StakeholderProfile {
  name: string;
  holderType: string;
  category: string;
  email: string | null;
  pan: string | null;
  address: string | null;
  nationality: string | null;
  residentStatus: string;
  fatherOrSpouseName: string | null;
  occupation: string | null;
  folio: string | null;
}

export interface RegisterInstrument {
  id: string;
  holder: string;
  holderType: string;
  kind: string;
  series: string;
  shares: number;
  vestedShares: number;
  investedInr: number;
  strikeInr: number;
  interestPct: number;
  discountPct: number;
  capInr: number;
  conversionRatio: number;
  issueDate: string | null;
}

export interface RegisterCompany {
  name: string;
  cin: string;
  faceValueInr: number;
}

const SHARE_KINDS = new Set(["equity", "ccps"]);
const NOTE_KINDS = new Set(["ccd", "isafe"]);

/** Signed change in units held caused by an event. */
export function signedQuantity(e: Pick<LedgerEvent, "eventType" | "quantity">): number {
  switch (e.eventType) {
    case "transfer_out":
    case "reduction":
    case "cancellation":
      return -e.quantity;
    default:
      return e.quantity;
  }
}

export const EVENT_LABEL: Record<string, string> = {
  allotment: "Allotment",
  grant: "Grant",
  pool_created: "Pool created",
  transfer_in: "Transfer in",
  transfer_out: "Transfer out",
  increase: "Increase",
  reduction: "Reduction",
  cancellation: "Cancelled",
  opening_balance: "Opening balance",
};

function ts(e: LedgerEvent) {
  return typeof e.createdAt === "string" ? Date.parse(e.createdAt) : e.createdAt.getTime();
}

export function sortEvents(events: LedgerEvent[]): LedgerEvent[] {
  // Within a day, keep write order; transfer_out precedes transfer_in so ranges can move between holders.
  return [...events].sort((a, b) => a.eventDate.localeCompare(b.eventDate) || ts(a) - ts(b) || (a.eventType === "transfer_out" ? -1 : 1));
}

export interface Range {
  from: number;
  to: number;
}

const rangeSize = (r: Range) => r.to - r.from + 1;

function takeRanges(ranges: Range[], qty: number, fromEnd = false): Range[] {
  const taken: Range[] = [];
  let left = Math.round(qty);
  while (left > 0 && ranges.length > 0) {
    const r = fromEnd ? ranges[ranges.length - 1]! : ranges[0]!;
    const size = rangeSize(r);
    if (size <= left) {
      taken.push({ ...r });
      if (fromEnd) ranges.pop();
      else ranges.shift();
      left -= size;
    } else if (fromEnd) {
      taken.push({ from: r.to - left + 1, to: r.to });
      r.to -= left;
      left = 0;
    } else {
      taken.push({ from: r.from, to: r.from + left - 1 });
      r.from += left;
      left = 0;
    }
  }
  return fromEnd ? taken.reverse() : taken;
}

export const formatRanges = (ranges: Range[]) =>
  ranges.length === 0 ? "—" : ranges.map((r) => (r.from === r.to ? `${r.from}` : `${r.from}–${r.to}`)).join(", ");

export interface MemberHistoryLine {
  date: string;
  type: string;
  series: string;
  quantity: number;
  pricePerUnit: number;
  counterparty: string | null;
  distinctive: string;
  balance: number;
}

export interface MemberClassHolding {
  kind: "equity" | "ccps";
  series: string;
  shares: number;
  nominalValueInr: number;
  distinctive: string;
}

export interface MemberEntry {
  folio: string;
  name: string;
  holderType: string;
  category: string;
  pan: string | null;
  email: string | null;
  address: string | null;
  nationality: string | null;
  residentStatus: string;
  fatherOrSpouseName: string | null;
  occupation: string | null;
  holdings: MemberClassHolding[];
  totalShares: number;
  becameMemberOn: string;
  ceasedOn: string | null;
  history: MemberHistoryLine[];
  missing: string[];
}

export interface AllotmentEntry {
  date: string;
  allottee: string;
  kind: string;
  series: string;
  quantity: number;
  pricePerUnit: number;
  premiumPerUnit: number;
  amountInr: number;
  distinctive: string;
  source: string;
  residentStatus: string;
}

export interface TransferEntry {
  date: string;
  transferor: string;
  transferee: string;
  kind: string;
  series: string;
  quantity: number;
  pricePerUnit: number;
  amountInr: number;
  distinctive: string;
  crossBorder: boolean;
}

export interface OtherSecurityEntry {
  holder: string;
  kind: string;
  series: string;
  allottedOn: string;
  principalInr: number;
  interestPct: number;
  discountPct: number;
  capInr: number;
  status: string;
  pan: string | null;
  residentStatus: string;
}

export interface EsopGrantEntry {
  grantee: string;
  scheme: string;
  grantDate: string;
  granted: number;
  vested: number;
  unvested: number;
  exercised: number;
  lapsed: number;
  exercisePriceInr: number;
  outstanding: number;
}

export interface EsopSchemeSummary {
  scheme: string;
  poolUnallocated: number;
  granted: number;
  vested: number;
  exercised: number;
  lapsed: number;
  outstanding: number;
}

export interface Registers {
  company: RegisterCompany;
  asOf: string;
  lastEventAt: string | null;
  eventCount: number;
  members: MemberEntry[];
  allotments: AllotmentEntry[];
  transfers: TransferEntry[];
  otherSecurities: OtherSecurityEntry[];
  esop: { schemes: EsopSchemeSummary[]; grants: EsopGrantEntry[] };
  reconciliation: { instrumentId: string; holder: string; series: string; ledger: number; capTable: number }[];
  gaps: { holder: string; missing: string[] }[];
}

const classKey = (kind: string, series: string) => (kind === "equity" ? "equity" : `ccps:${series}`);

export function buildRegisters(input: {
  company: RegisterCompany;
  events: LedgerEvent[];
  instruments: RegisterInstrument[];
  stakeholders: StakeholderProfile[];
  asOf?: string;
}): Registers {
  const { company, instruments } = input;
  const events = sortEvents(input.events);
  const profiles = new Map(input.stakeholders.map((s) => [s.name, s]));
  const fv = company.faceValueInr || 0;

  // Distinctive numbers run per class: equity has one series of numbers, each preference class its own.
  const nextNumber = new Map<string, number>();
  const holderRanges = new Map<string, Range[]>(); // `${holder}|${classKey}`
  const pendingTransfers = new Map<string, Range[]>();
  const balances = new Map<string, number>(); // `${holder}|${kind}|${series}`
  const memberOrder: string[] = [];
  const memberFirst = new Map<string, string>();
  const memberLast = new Map<string, string>();
  const histories = new Map<string, MemberHistoryLine[]>();

  const allotments: AllotmentEntry[] = [];
  const transfers: TransferEntry[] = [];
  const transferRows = new Map<string, TransferEntry>();

  for (const e of events) {
    if (!SHARE_KINDS.has(e.kind)) continue;
    const ck = classKey(e.kind, e.series);
    const hk = `${e.holder}|${ck}`;
    const ranges = holderRanges.get(hk) ?? [];
    holderRanges.set(hk, ranges);
    let moved: Range[] = [];
    const qty = Math.round(e.quantity);

    if (["allotment", "opening_balance", "increase"].includes(e.eventType)) {
      const start = nextNumber.get(ck) ?? 1;
      if (qty > 0) {
        moved = [{ from: start, to: start + qty - 1 }];
        nextNumber.set(ck, start + qty);
        ranges.push(...moved);
      }
      allotments.push({
        date: e.eventDate,
        allottee: e.holder,
        kind: e.kind,
        series: e.series,
        quantity: e.quantity,
        pricePerUnit: e.pricePerUnit,
        premiumPerUnit: Math.max(0, e.pricePerUnit - fv),
        amountInr: e.amountInr,
        distinctive: formatRanges(moved),
        source: e.source,
        residentStatus: profiles.get(e.holder)?.residentStatus ?? "unknown",
      });
    } else if (e.eventType === "transfer_out") {
      moved = takeRanges(ranges, qty);
      pendingTransfers.set(`${e.batchId}|${ck}`, moved.map((r) => ({ ...r })));
      const row: TransferEntry = {
        date: e.eventDate,
        transferor: e.holder,
        transferee: e.counterparty ?? "—",
        kind: e.kind,
        series: e.series,
        quantity: e.quantity,
        pricePerUnit: e.pricePerUnit,
        amountInr: e.amountInr,
        distinctive: formatRanges(moved),
        crossBorder: false,
      };
      transfers.push(row);
      if (e.batchId) transferRows.set(e.batchId, row);
    } else if (e.eventType === "transfer_in") {
      moved = pendingTransfers.get(`${e.batchId}|${ck}`) ?? [];
      pendingTransfers.delete(`${e.batchId}|${ck}`);
      ranges.push(...moved);
      ranges.sort((a, b) => a.from - b.from);
    } else if (e.eventType === "reduction" || e.eventType === "cancellation") {
      moved = takeRanges(ranges, qty, true);
    }

    const bk = `${e.holder}|${e.kind}|${e.series}`;
    balances.set(bk, (balances.get(bk) ?? 0) + signedQuantity(e));

    if (!memberFirst.has(e.holder)) {
      memberFirst.set(e.holder, e.eventDate);
      memberOrder.push(e.holder);
    }
    memberLast.set(e.holder, e.eventDate);
    const total = balances.get(bk) ?? 0;
    const hist = histories.get(e.holder) ?? [];
    hist.push({
      date: e.eventDate,
      type: EVENT_LABEL[e.eventType] ?? e.eventType,
      series: e.series,
      quantity: signedQuantity(e),
      pricePerUnit: e.pricePerUnit,
      counterparty: e.counterparty,
      distinctive: formatRanges(moved),
      balance: total,
    });
    histories.set(e.holder, hist);
  }

  for (const row of transfers) {
    const from = profiles.get(row.transferor)?.residentStatus;
    const to = profiles.get(row.transferee)?.residentStatus;
    row.crossBorder = (from === "non_resident") !== (to === "non_resident") && Boolean(from && to) && from !== "unknown" && to !== "unknown";
  }

  // Folios: keep any on file, then number the rest in order of first entry.
  const usedFolios = new Set(input.stakeholders.map((s) => s.folio).filter(Boolean) as string[]);
  let folioSeq = 1;
  const nextFolio = () => {
    let f: string;
    do f = `F-${String(folioSeq++).padStart(4, "0")}`;
    while (usedFolios.has(f));
    usedFolios.add(f);
    return f;
  };

  const members: MemberEntry[] = memberOrder.map((name) => {
    const p = profiles.get(name);
    const holdings: MemberClassHolding[] = [];
    for (const [k, v] of balances) {
      const [holder, kind, ...rest] = k.split("|");
      if (holder !== name || v <= 0) continue;
      const series = rest.join("|");
      holdings.push({
        kind: kind as "equity" | "ccps",
        series,
        shares: v,
        nominalValueInr: v * fv,
        distinctive: formatRanges(holderRanges.get(`${name}|${classKey(kind!, series)}`) ?? []),
      });
    }
    const totalShares = holdings.reduce((a, h) => a + h.shares, 0);
    const holderType = p?.holderType ?? instruments.find((i) => i.holder === name)?.holderType ?? "investor";
    const missing: string[] = [];
    if (!p?.pan) missing.push("PAN");
    if (!p?.address) missing.push("Address");
    if (!p || p.residentStatus === "unknown") missing.push("Residency");
    if ((p?.category ?? "individual") === "individual" && !p?.fatherOrSpouseName) missing.push("Father's/spouse's name");
    return {
      folio: p?.folio || nextFolio(),
      name,
      holderType,
      category: p?.category ?? "individual",
      pan: p?.pan ?? null,
      email: p?.email ?? null,
      address: p?.address ?? null,
      nationality: p?.nationality ?? null,
      residentStatus: p?.residentStatus ?? "unknown",
      fatherOrSpouseName: p?.fatherOrSpouseName ?? null,
      occupation: p?.occupation ?? null,
      holdings,
      totalShares,
      becameMemberOn: memberFirst.get(name)!,
      ceasedOn: totalShares <= 0 ? memberLast.get(name)! : null,
      history: histories.get(name) ?? [],
      missing,
    };
  });

  // MGT-2: CCDs and convertible notes, one line per instrument with its allotment date from the ledger.
  const firstDate = new Map<string, string>();
  for (const e of events) if (e.instrumentId && !firstDate.has(e.instrumentId)) firstDate.set(e.instrumentId, e.eventDate);
  const otherSecurities: OtherSecurityEntry[] = instruments
    .filter((i) => NOTE_KINDS.has(i.kind))
    .map((i) => ({
      holder: i.holder,
      kind: i.kind,
      series: i.series,
      allottedOn: i.issueDate ?? firstDate.get(i.id) ?? "—",
      principalInr: i.investedInr,
      interestPct: i.interestPct,
      discountPct: i.discountPct,
      capInr: i.capInr,
      status: "Outstanding (unconverted)",
      pan: profiles.get(i.holder)?.pan ?? null,
      residentStatus: profiles.get(i.holder)?.residentStatus ?? "unknown",
    }));

  // SH-6: per grant, with lapses from cancellations / reductions in the ledger.
  const lapsedByInstrument = new Map<string, number>();
  for (const e of events) {
    if (e.kind !== "esop_grant" || !e.instrumentId) continue;
    if (e.eventType === "reduction" || e.eventType === "cancellation") {
      lapsedByInstrument.set(e.instrumentId, (lapsedByInstrument.get(e.instrumentId) ?? 0) + e.quantity);
    }
  }
  const grants: EsopGrantEntry[] = instruments
    .filter((i) => i.kind === "esop_grant")
    .map((i) => {
      const vested = Math.min(i.shares, i.vestedShares);
      return {
        grantee: i.holder,
        scheme: i.series,
        grantDate: i.issueDate ?? firstDate.get(i.id) ?? "—",
        granted: i.shares + (lapsedByInstrument.get(i.id) ?? 0),
        vested,
        unvested: Math.max(0, i.shares - vested),
        exercised: 0,
        lapsed: lapsedByInstrument.get(i.id) ?? 0,
        exercisePriceInr: i.strikeInr,
        outstanding: i.shares,
      };
    });
  const schemeMap = new Map<string, EsopSchemeSummary>();
  const scheme = (name: string) => {
    let s = schemeMap.get(name);
    if (!s) {
      s = { scheme: name, poolUnallocated: 0, granted: 0, vested: 0, exercised: 0, lapsed: 0, outstanding: 0 };
      schemeMap.set(name, s);
    }
    return s;
  };
  for (const i of instruments.filter((x) => x.kind === "esop_pool")) scheme(i.series).poolUnallocated += i.shares;
  for (const g of grants) {
    const s = scheme(g.scheme);
    s.granted += g.granted;
    s.vested += g.vested;
    s.lapsed += g.lapsed;
    s.outstanding += g.outstanding;
  }

  // Ledger vs cap table, per instrument. Anything here means a change bypassed the ledger.
  const ledgerByInstrument = new Map<string, number>();
  for (const e of events) {
    if (!e.instrumentId) continue;
    ledgerByInstrument.set(e.instrumentId, (ledgerByInstrument.get(e.instrumentId) ?? 0) + signedQuantity(e));
  }
  const reconciliation = instruments
    .filter((i) => !NOTE_KINDS.has(i.kind) && i.kind !== "rev_share")
    .map((i) => ({ instrumentId: i.id, holder: i.holder, series: i.series, ledger: ledgerByInstrument.get(i.id) ?? 0, capTable: i.shares }))
    .filter((r) => Math.abs(r.ledger - r.capTable) > 0.5);

  const lastEvent = events.reduce<LedgerEvent | null>((a, e) => (!a || ts(e) > ts(a) ? e : a), null);

  return {
    company,
    asOf: input.asOf ?? new Date().toISOString().slice(0, 10),
    lastEventAt: lastEvent ? new Date(ts(lastEvent)).toISOString() : null,
    eventCount: events.length,
    members,
    allotments,
    transfers,
    otherSecurities,
    esop: { schemes: [...schemeMap.values()], grants },
    reconciliation,
    gaps: members.filter((m) => !m.ceasedOn && m.missing.length > 0).map((m) => ({ holder: m.name, missing: m.missing })),
  };
}

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

export function toCsv(header: string[], rows: unknown[][], title?: string): string {
  return [title ? csvCell(title) : null, header.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))]
    .filter((l) => l !== null)
    .join("\n");
}

export function membersCsv(r: Registers): string {
  return toCsv(
    ["Folio", "Name", "Father's/spouse's name", "Category", "PAN", "Address", "Email", "Nationality", "Residential status", "Occupation", "Class", "Shares", "Nominal value (INR)", "Distinctive numbers", "Date of becoming member", "Date of cessation"],
    r.members.flatMap((m) =>
      (m.holdings.length ? m.holdings : [{ kind: "equity", series: "—", shares: 0, nominalValueInr: 0, distinctive: "—" } as MemberClassHolding]).map((h) => [
        m.folio, m.name, m.fatherOrSpouseName, m.category, m.pan, m.address, m.email, m.nationality, m.residentStatus, m.occupation,
        h.kind === "equity" ? "Equity" : h.series, h.shares, h.nominalValueInr, h.distinctive, m.becameMemberOn, m.ceasedOn,
      ]),
    ),
    `Register of members (Form MGT-1) — ${r.company.name} (${r.company.cin}) — draft as on ${r.asOf}`,
  );
}

export function allotmentsCsv(r: Registers): string {
  return toCsv(
    ["Date", "Allottee", "Security", "Series", "Quantity", "Price per unit (INR)", "Premium per unit (INR)", "Consideration (INR)", "Distinctive numbers", "Residential status", "Source"],
    r.allotments.map((a) => [a.date, a.allottee, a.kind, a.series, a.quantity, a.pricePerUnit, a.premiumPerUnit, a.amountInr, a.distinctive, a.residentStatus, a.source]),
    `Register of allotments — ${r.company.name} — draft as on ${r.asOf}`,
  );
}

export function transfersCsv(r: Registers): string {
  return toCsv(
    ["Date", "Transferor", "Transferee", "Security", "Series", "Quantity", "Price per unit (INR)", "Consideration (INR)", "Distinctive numbers", "Resident/non-resident transfer"],
    r.transfers.map((t) => [t.date, t.transferor, t.transferee, t.kind, t.series, t.quantity, t.pricePerUnit, t.amountInr, t.distinctive, t.crossBorder ? "Yes" : "No"]),
    `Register of transfers — ${r.company.name} — draft as on ${r.asOf}`,
  );
}

export function esopCsv(r: Registers): string {
  return toCsv(
    ["Employee", "Scheme", "Grant date", "Options granted", "Vested", "Unvested", "Exercised", "Lapsed", "Exercise price (INR)", "Options in force"],
    r.esop.grants.map((g) => [g.grantee, g.scheme, g.grantDate, g.granted, g.vested, g.unvested, g.exercised, g.lapsed, g.exercisePriceInr, g.outstanding]),
    `Register of employee stock options (Form SH-6) — ${r.company.name} — draft as on ${r.asOf}`,
  );
}

export function otherSecuritiesCsv(r: Registers): string {
  return toCsv(
    ["Holder", "Security", "Series", "Allotted on", "Principal (INR)", "Interest %", "Discount %", "Valuation cap (INR)", "PAN", "Residential status", "Status"],
    r.otherSecurities.map((o) => [o.holder, o.kind, o.series, o.allottedOn, o.principalInr, o.interestPct, o.discountPct, o.capInr, o.pan, o.residentStatus, o.status]),
    `Register of debenture holders and other security holders (Form MGT-2) — ${r.company.name} — draft as on ${r.asOf}`,
  );
}
